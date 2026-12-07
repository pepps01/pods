CREATE TYPE "public"."withdrawal_status" AS ENUM('requested', 'processing', 'paid', 'failed');--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'withdrawal.paid';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'withdrawal.failed';--> statement-breakpoint
ALTER TYPE "public"."wallet_owner" ADD VALUE 'payouts';--> statement-breakpoint
CREATE TABLE "payout_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"bank_code" text NOT NULL,
	"bank_name" text NOT NULL,
	"account_last4" char(4) NOT NULL,
	"account_name" text NOT NULL,
	"recipient_code" text NOT NULL,
	"verified_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reconciliation_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	"wallets_checked" integer NOT NULL,
	"entries_checked" integer NOT NULL,
	"unbalanced_txns" jsonb NOT NULL,
	"drifts" jsonb NOT NULL,
	"ok" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "withdrawals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"wallet_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"status" "withdrawal_status" DEFAULT 'requested' NOT NULL,
	"provider" text NOT NULL,
	"reference" text NOT NULL,
	"provider_ref" text,
	"recipient_code" text NOT NULL,
	"bank_name" text NOT NULL,
	"account_last4" char(4) NOT NULL,
	"account_name" text NOT NULL,
	"failure_reason" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "withdrawals_amount_ck" CHECK ("withdrawals"."amount_minor" > 0)
);
--> statement-breakpoint
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_creator_id_users_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_creator_id_users_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payout_accounts_creator_uq" ON "payout_accounts" USING btree ("creator_id");--> statement-breakpoint
CREATE UNIQUE INDEX "withdrawals_reference_uq" ON "withdrawals" USING btree ("provider","reference");--> statement-breakpoint
CREATE INDEX "withdrawals_creator_idx" ON "withdrawals" USING btree ("creator_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "withdrawals_due_idx" ON "withdrawals" USING btree ("next_attempt_at") WHERE "withdrawals"."status" = 'requested';--> statement-breakpoint
CREATE INDEX "withdrawals_status_idx" ON "withdrawals" USING btree ("status","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_clearing_once_uq" ON "ledger_entries" USING btree ("ref_id") WHERE "ledger_entries"."ref_type" = 'clearing' and "ledger_entries"."direction" = 'debit';