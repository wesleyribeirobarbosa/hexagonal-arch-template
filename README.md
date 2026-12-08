<img src=".github/banner.svg" width="100%" alt="hexagonal-arch-template: a TypeScript microservice built on ports and adapters, the domain at the core, Fastify and MongoDB at the edges.">

<p>
  <a href="https://github.com/wesleyribeirobarbosa/hexagonal-arch-template/actions/workflows/ci.yml"><img src="https://github.com/wesleyribeirobarbosa/hexagonal-arch-template/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/node-22-5fa04e?logo=nodedotjs&logoColor=white" alt="Node.js 22">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white" alt="TypeScript strict">
  <img src="https://img.shields.io/badge/coverage-99%25-05f5ff" alt="Coverage 99%">
  <img src="https://img.shields.io/badge/license-MIT-9a98a8" alt="MIT license">
</p>

# hexagonal-arch-template

A production-shaped starting point for **Node.js microservices in TypeScript**, built on the **hexagonal architecture** (ports and adapters).

The business rules sit in the middle, as plain functions with no framework, no database and no decorators. HTTP comes in through a Fastify adapter; persistence goes out through a repository port with two interchangeable adapters (in memory and MongoDB); domain events leave through a publisher port. Swap any edge without touching the core, and test the core without starting anything.

It ships a small but real **orders** service so every piece has something to do: validation, money in cents, a status machine, optimistic concurrency, domain events, problem details, health checks and OpenAPI docs.

```bash
npm install
npm run dev          # http://localhost:3000/docs
```

No database needed to start: it runs in memory by default and uses MongoDB with one environment variable.

## What you get

|                              |                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| **Hexagonal core**           | Domain and use cases with zero framework imports, enforced by a test and a lint rule              |
| **Functional style**         | Immutable entities, pure domain functions, use cases as closures over their ports                 |
| **Errors as values**         | `Result<T, E>` everywhere; failures are typed, exhaustive and mapped to HTTP in one table         |
| **Two persistence adapters** | In memory and MongoDB, both proven by the same contract test suite                                |
| **Optimistic concurrency**   | Every change bumps a `version`; a stale write gets `409` instead of silently winning              |
| **Domain events**            | `order.created`, `order.confirmed`, `order.cancelled`, published only after the save succeeds     |
| **HTTP done right**          | Fastify 5, Zod validation, RFC 9457 problem details, `Location` headers, request ids              |
| **OpenAPI**                  | Generated from the same Zod schemas that validate requests, served at `/docs`                     |
| **Operations**               | Validated config, structured logs (pino), liveness and readiness probes, graceful shutdown        |
| **Quality gates**            | Vitest (unit, contract, HTTP, integration with a real mongod), 99% coverage, ESLint, Prettier, CI |
| **Container ready**          | Multi-stage Dockerfile running as non-root with a health check, Compose file with MongoDB         |

## Architecture

```mermaid
flowchart LR
    subgraph in["Driving adapters"]
        http["HTTP<br/>Fastify + Zod"]
    end

    subgraph core["Core (no frameworks)"]
        direction TB
        portsIn{{"Inbound ports<br/>CreateOrder, GetOrder,<br/>ListOrders, ConfirmOrder,<br/>CancelOrder"}}
        useCases["Use cases<br/>makeOrderUseCases()"]
        domain["Domain<br/>Order, OrderEvent,<br/>Result"]
        portsOut{{"Outbound ports<br/>OrderRepository, EventPublisher,<br/>Clock, IdGenerator"}}
        portsIn --> useCases --> domain
        useCases --> portsOut
    end

    subgraph out["Driven adapters"]
        mem["InMemoryOrderRepository"]
        mongo["MongoOrderRepository"]
        events["LoggerEventPublisher"]
        sys["systemClock, uuidGenerator"]
    end

    http --> portsIn
    portsOut -.-> mem & mongo & events & sys
```

Dependencies point inward only. `src/container.ts`, the composition root, is the single file that knows every adapter and decides which one plugs into each port.

### How a request flows

```mermaid
sequenceDiagram
    participant C as Client
    participant H as HTTP adapter
    participant U as Use case
    participant D as Domain
    participant R as OrderRepository
    participant E as EventPublisher

    C->>H: POST /orders/42/confirm
    H->>U: confirmOrder("42")
    U->>R: findById("42")
    R-->>U: Order (version 1)
    U->>D: confirmOrder(order, now)
    D-->>U: ok({ order v2, events })
    U->>R: save(order v2)
    R-->>U: ok (or order.conflict)
    U->>E: publish([order.confirmed])
    U-->>H: ok(order)
    H-->>C: 200 OrderResponse
```

## Project layout

```text
src/
├── domain/                     pure business rules, no I/O
│   ├── shared/result.ts        Result<T, E>, ok(), err()
│   └── order/
│       ├── order.ts            Order entity, createOrder, confirmOrder, cancelOrder
│       └── order-events.ts     events the domain emits
├── application/
│   ├── ports/in.ts             what the service offers (use case signatures, errors)
│   ├── ports/out.ts            what it needs (repository, publisher, clock, ids, health)
│   └── use-cases/orders.ts     makeOrderUseCases(deps): the application flow
├── adapters/
│   ├── in/http/                Fastify server, routes, schemas, error to HTTP mapping
│   └── out/
│       ├── persistence/        in-memory and MongoDB repositories
│       ├── events/             logger and in-memory publishers
│       └── system/             real clock and UUIDs
├── config/env.ts               environment parsed and validated with Zod
├── container.ts                composition root: wires adapters to ports
└── main.ts                     process entry: logger, server, graceful shutdown

test/
├── unit/                       domain rules and use cases with fakes, no I/O
├── contract/                   one suite every OrderRepository must pass
├── http/                       the HTTP adapter through fastify.inject
├── integration/                the whole service wired, memory and real MongoDB
└── architecture/               fails if the core imports an adapter or a framework
```

## The pattern in code

The domain is data plus pure functions. A change returns the new state and the events that explain it:

```ts
export function confirmOrder(order: Order, now: Date): Result<Change, OrderError> {
  return transition(order, 'confirmed', now, { type: 'order.confirmed', orderId: order.id, occurredAt: now });
}
```

Use cases are closures over ports. Nothing here knows Fastify or MongoDB exist:

```ts
export function makeOrderUseCases({ orders, events, clock, ids }: Dependencies): OrderUseCases {
  async function commit(change: Change) {
    const saved = await orders.save(change.order); // optimistic concurrency inside the adapter
    if (!saved.ok) return saved;
    await events.publish(change.events); // never announce a change that was not stored
    return ok(change.order);
  }
  // ...
}
```

The HTTP adapter only translates. Every application error has exactly one status code, and the compiler complains if a new error type is added without one:

```ts
const STATUS: Record<ApplicationError['type'], number> = {
  'order.invalid_item': 422,
  'order.invalid_transition': 409,
  'order.conflict': 409,
  'order.not_found': 404,
  // ...
};
```

## API

| Method | Path                                         | Success                     | Errors                                  |
| ------ | -------------------------------------------- | --------------------------- | --------------------------------------- |
| `POST` | `/orders`                                    | `201` + `Location`          | `400` invalid body, `422` business rule |
| `GET`  | `/orders?status=&customerId=&limit=&offset=` | `200` page                  | `400`                                   |
| `GET`  | `/orders/:id`                                | `200`                       | `404`                                   |
| `POST` | `/orders/:id/confirm`                        | `200`                       | `404`, `409` transition or conflict     |
| `POST` | `/orders/:id/cancel`                         | `200`                       | `404`, `409`                            |
| `GET`  | `/health/live`, `/health/ready`              | `200`                       | `503` when a dependency is down         |
| `GET`  | `/docs`                                      | Swagger UI and `/docs/json` |                                         |

Errors follow RFC 9457:

```json
{
  "type": "order.invalid_transition",
  "title": "Status change not allowed",
  "status": 409,
  "from": "cancelled",
  "to": "confirmed"
}
```

Try it with the ready-made requests in [`requests.http`](requests.http), or:

```bash
curl -X POST localhost:3000/orders -H 'content-type: application/json' \
  -d '{"customerId":"customer-123","items":[{"sku":"KB-0042","quantity":2,"unitPriceCents":4990}]}'
```

## Running

### Locally

```bash
cp .env.example .env     # optional, every setting has a default
npm run dev              # watch mode, pretty logs
```

To use MongoDB instead of memory:

```bash
PERSISTENCE=mongo MONGO_URL=mongodb://localhost:27017 npm run dev
```

### With Docker

```bash
docker compose up --build    # service on :3000 with MongoDB
```

### Configuration

| Variable      | Default       |                                    |
| ------------- | ------------- | ---------------------------------- |
| `PORT`        | `3000`        |                                    |
| `HOST`        | `0.0.0.0`     |                                    |
| `LOG_LEVEL`   | `info`        | `fatal` … `trace`, `silent`        |
| `PERSISTENCE` | `memory`      | `memory` or `mongo`                |
| `MONGO_URL`   |               | required when `PERSISTENCE=mongo`  |
| `MONGO_DB`    | `orders`      |                                    |
| `NODE_ENV`    | `development` | `development` turns on pretty logs |

A wrong value stops the service at startup with a message naming the setting.

## Testing

```bash
npm test                 # all suites, about 2 s
npm run test:coverage    # with thresholds (90% lines, functions, statements)
npm run check            # typecheck + lint + format + coverage, what CI runs
```

- **Unit** tests run the domain and the use cases with fakes: a fixed clock, sequential ids, an in-memory publisher.
- **Contract** tests are written once and run against every `OrderRepository`. A new database adapter is done when it passes them.
- **HTTP** tests drive the real Fastify server through `inject`, no network.
- **Integration** tests wire the whole service as in production, once in memory and once against a real `mongod` started by [mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server). No Docker needed.
- **Architecture** test reads the imports of `src/domain` and `src/application` and fails if they reach an adapter or a package.

## Making it yours

1. Click **Use this template** (or clone), rename the package.
2. Replace `src/domain/order` with your aggregate: data, pure functions, typed errors, events.
3. Declare the use cases in `ports/in.ts` and what they need in `ports/out.ts`.
4. Implement them in `use-cases/`, test them with fakes.
5. Write adapters for the ports, run them through a contract suite.
6. Wire everything in `container.ts`. Add routes in `adapters/in/http`.

Need a message broker? Implement `EventPublisher` for Kafka, RabbitMQ or SNS and change one line in the container. Need a queue consumer as an entry point? It is another driving adapter calling the same use cases as HTTP.

## Stack

Node.js 22 · TypeScript (strict) · Fastify 5 · Zod 4 · MongoDB driver · pino · Vitest · mongodb-memory-server · ESLint · Prettier · Docker

## License

[MIT](LICENSE)
