# TRUSTFLOW — Trusted Agentic Payment Execution Infrastructure

> **ALLOW → EXECUTE → VERIFY → RECOVER**
>
> Core principle: **UNKNOWN ≠ FAILED** — never blindly retry on PAYMENT_UNKNOWN state.

TRUSTFLOW is a full-stack infrastructure layer for AI agent payment execution. It demonstrates how autonomous agents can execute financial transactions with safety guarantees: deterministic authorization, idempotent execution, unknown-state verification, and intelligent recovery — with a complete audit trail.

---

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind CSS |
| Database | better-sqlite3 (SQLite, no external binaries) |
| Payments | Razorpay Test Mode (demo fallback built-in) |
| AI (intent parsing) | Anthropic → OpenAI → deterministic fallback |
| State Machine | Custom 15-state machine with validated transitions |

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Add your Razorpay test keys (or leave as demo mode)

# 3. Run development server
npm run dev

# 4. Open dashboard
open http://localhost:3000/dashboard
```

The SQLite database (`trustflow.db`) is auto-created on first run. No migrations needed.

---

## Architecture

### State Machine (15 States)

```
INTENT_CREATED → ORDER_CREATED → PAYMENT_INITIATED
    ↓                                    ↓
 BLOCKED                    ┌── PAYMENT_CAPTURED → COMPLETED
                            ├── PAYMENT_FAILED → RECOVERY_REQUIRED → RECOVERY_IN_PROGRESS
                            └── PAYMENT_UNKNOWN ─── VERIFY FIRST ──→ (above)
                                     ↑
                            UNKNOWN ≠ FAILED — never retry blindly
```

Terminal states: `COMPLETED`, `BLOCKED`, `EXPIRED`

### Core Modules

| Module | Path | Purpose |
|---|---|---|
| State Machine | `lib/state-machine/` | 15 states, validated transitions |
| Authorization | `lib/authorization/` | Deterministic intent enforcement |
| Idempotency | `lib/idempotency/` | SHA256-based duplicate prevention |
| Recovery Engine | `lib/recovery/` | `decide()` and `afterVerification()` |
| Razorpay | `lib/razorpay/` | Order creation, demo mode |
| AI Parser | `lib/ai/` | Intent extraction with 3-tier fallback |
| Webhooks | `lib/webhooks/` | Signature verification, state mapping |
| Database | `lib/database/` | Full SQLite layer, synchronous |

### Idempotency Key

```
SHA256(intentId:executionVersion) → hex string
```

Every transaction gets a deterministic key. Duplicate requests return the existing transaction; no double charge possible.

---

## API Reference

### Intents
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/intents` | Create intent contract (AI-parsed) |
| `GET` | `/api/intents` | List all intents |
| `POST` | `/api/intents/:id/authorize` | APPROVE or REJECT intent |
| `GET` | `/api/intents/:id/versions` | Immutable version history |

### Transactions
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/transactions` | Create transaction (authorization check) |
| `GET` | `/api/transactions` | List all transactions |
| `POST` | `/api/transactions/:id/execute` | Initiate payment |
| `POST` | `/api/transactions/:id/verify` | Verify UNKNOWN state (NEVER retry before this) |
| `POST` | `/api/transactions/:id/recover` | Recovery engine decision |
| `GET` | `/api/transactions/:id/events` | Full audit trail |

### System
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/simulations` | Run failure scenarios |
| `GET` | `/api/simulations` | List available scenarios |
| `GET` | `/api/analytics` | KPI metrics |
| `GET` | `/api/audit` | Audit event log |
| `POST` | `/api/metrics/reset` | Reset demo metrics |
| `POST` | `/api/webhooks/razorpay` | Razorpay webhook handler |

---

## Dashboard Pages

| Page | Route | Description |
|---|---|---|
| Overview | `/dashboard` | System-wide metrics, live activity, architecture |
| Agent Console | `/dashboard/agent` | Conversational payment agent UI |
| Transactions | `/dashboard/transactions` | All transactions with state filtering |
| Transaction Detail | `/dashboard/transactions/:id` | Timeline, attempts, recovery actions |
| Failure Simulator | `/dashboard/simulator` | 11 failure scenario simulations |
| Recovery Center | `/dashboard/recovery` | Manage UNKNOWN and FAILED transactions |
| Audit Ledger | `/dashboard/audit` | Live, filterable audit log |
| Analytics | `/dashboard/analytics` | Charts, before/after comparisons |
| Intent Contracts | `/dashboard/intents` | View and manage intent contracts |

---

## Key Safety Properties

### 1. UNKNOWN ≠ FAILED
When a payment gateway times out, the transaction enters `PAYMENT_UNKNOWN`. The system **never** retries without first calling `/verify`. This prevents double-charges when the original payment actually succeeded.

### 2. Deterministic Authorization
All authorization checks are synchronous and deterministic — never AI-based. Rules: amount within limit, currency match, expiry check, quantity limit, idempotency check.

### 3. Idempotent Execution
Every payment attempt has a unique SHA256 key. Duplicate requests at any layer return the existing result immediately.

### 4. Complete Audit Trail
Every state change, authorization decision, webhook receipt, and recovery action is recorded in `AuditEvent` with actor, reason, and metadata.

### 5. Immutable Intent Versions
Intent contracts are versioned. Mutations create new versions; the original is preserved.

---

## Environment Variables

```env
# Required (or demo mode activates automatically)
RAZORPAY_KEY_ID=rzp_test_xxxxx
RAZORPAY_KEY_SECRET=xxxxx
RAZORPAY_WEBHOOK_SECRET=xxxxx

# Optional — AI intent parsing
ANTHROPIC_API_KEY=sk-ant-xxxxx
OPENAI_API_KEY=sk-xxxxx

# Demo mode (default: true if no real keys)
NEXT_PUBLIC_DEMO_MODE=true
```

Demo mode activates when `RAZORPAY_KEY_ID` is `rzp_test_demo` or unset. All payments are simulated; no real money moves.

---

## Failure Scenarios

Run via `/dashboard/simulator` or `POST /api/simulations`:

| Scenario | Description |
|---|---|
| `payment_unknown` | Gateway timeout — UNKNOWN state created, retry blocked |
| `payment_failed` | Definitive failure — safe to retry |
| `duplicate_attempt` | Idempotency engine blocks duplicate |
| `amount_changed` | Amount exceeds intent maximum — blocked |
| `authorization_expired` | Intent expired — blocked before payment |
| `late_authorization` | Original already completed — duplicate blocked |
| `payment_success_response_lost` | Captured but response lost — verify first |
| `gateway_timeout` | Network timeout simulation |
| `partial_capture` | Partial amount captured |
| `double_debit` | Double capture attempt blocked |
| `webhook_replay` | Duplicate webhook safely ignored |

---

## Project Structure

```
trustflow/
├── app/
│   ├── api/                    # API routes
│   │   ├── intents/
│   │   ├── transactions/
│   │   ├── simulations/
│   │   ├── analytics/
│   │   ├── audit/
│   │   ├── metrics/
│   │   └── webhooks/
│   └── dashboard/              # UI pages
│       ├── agent/              # AI Agent Console
│       ├── analytics/
│       ├── audit/
│       ├── intents/
│       ├── recovery/
│       ├── simulator/
│       └── transactions/
├── lib/
│   ├── ai/                     # Intent parsing (Anthropic/OpenAI/fallback)
│   ├── authorization/          # Deterministic auth engine
│   ├── database/               # SQLite layer (better-sqlite3)
│   ├── idempotency/            # Key generation
│   ├── razorpay/               # Payment gateway
│   ├── recovery/               # Recovery engine
│   ├── state-machine/          # 15-state FSM
│   └── webhooks/               # Webhook verification
└── scripts/
    └── seed.ts                 # Database seeder
```

---

## Design Decisions

**SQLite over PostgreSQL** — Avoids external binary downloads (Prisma 5 requires `binaries.prisma.sh`). `better-sqlite3` is synchronous, embedded, and zero-dependency for the database layer.

**Synchronous DB calls** — `better-sqlite3` is sync. No `await` needed on db calls, which simplifies error handling and avoids async state inconsistencies.

**No glassmorphism** — Serious fintech infrastructure aesthetic. Near-black background (#0a0b0e), muted accents, data-dense layouts.

**Demo mode transparent** — Every simulated action is labeled "SIMULATED DEMO — No real money moves". The UI shows a persistent DEMO MODE badge.

---

*Built for the TRUSTFLOW Buildathon. SIMULATED DEMO — No real money moves.*
