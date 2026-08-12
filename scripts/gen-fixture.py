#!/usr/bin/env python3
"""Regenerate src/lib/seed.fixture.ts from the CSVs in seed/.

seed/ holds the real financial data and is deliberately not in version control,
so the generated fixture is not either. The CSVs are reference data — they are
never imported into Supabase (that is what seed/08_supabase_schema_and_seed.sql
does). They exist so the reconciliation tests assert against the real seeded
position instead of a hand-typed copy.

    python3 scripts/gen-fixture.py
"""

import csv
import json
import os
import re

os.chdir(os.path.join(os.path.dirname(__file__), '..'))

SEED = 'seed'


def rows(path):
    with open(os.path.join(SEED, path)) as fh:
        return list(csv.DictReader(fh))


def n(value, default=0.0):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def s(value):
    return value if value not in ('', None) else None


contracts = [
    {
        'id': f'c{i}',
        'contract_ref': r['contract_ref'],
        'supplier': r['supplier'],
        'name': r['name'],
        'contract_value': n(r['contract_value']),
        'notes': s(r['notes']),
    }
    for i, r in enumerate(rows('01_contracts.csv'))
]

lines = [
    {
        'id': f'b{i}',
        'item': r['item'],
        'supplier': s(r['supplier']),
        'brand': s(r['brand']),
        'notes': s(r['notes']),
        'category': s(r['category']),
        'payment_method': s(r['payment_method']),
        'amount': n(r['amount']),
        'status': r['status'],
        'contract_ref': s(r['contract_ref']),
        'reference': s(r['reference']),
        'saving': n(r['saving']),
        'sort_order': i,
    }
    for i, r in enumerate(rows('02_budget_lines.csv'))
]

invoices = [
    {
        'id': f'i{i}',
        'invoice_ref': r['invoice_ref'],
        'contract_ref': s(r['contract_ref']),
        'supplier': r['supplier'],
        'description': s(r['description']),
        'invoice_date': r['invoice_date'],
        'due_date': s(r['due_date']),
        'amount': n(r['amount']),
        'payment_method': r['payment_method'],
        'status': r['status'],
        'notes': None,
    }
    for i, r in enumerate(rows('03_invoices.csv'))
]

payments = [
    {
        'id': f'p{i}',
        'invoice_ref': r['invoice_ref'],
        'payment_date': r['payment_date'],
        'amount': n(r['amount']),
        'payment_method': r['payment_method'],
        'notes': None,
    }
    for i, r in enumerate(rows('04_payments.csv'))
]

events = [
    {
        'id': f'e{i}',
        'event_date': r['event_date'],
        'label': r['label'],
        'direction': r['direction'],
        'amount': n(r['amount']),
        'category': s(r['category']),
        'basis': r['basis'],
        'in_scope_2026': r['in_scope_2026'] in ('1', 'true', 'True', 't'),
        'notes': None,
    }
    for i, r in enumerate(rows('05_cashflow_events.csv'))
]

phasing = [
    {'month': r['month'], 'pct_of_outstanding': n(r['pct_of_outstanding'])}
    for r in rows('06_build_phasing.csv')
]

shares = [
    {
        'id': f's{i}',
        'vest_year': int(r['vest_year']),
        'vest_date': r['vest_date'],
        'shares_after_tax': n(r['shares_after_tax']),
        'net_usd': n(r['net_usd']),
        'net_gbp': n(r['net_gbp']),
        'assumed_price_usd': n(r['assumed_price_usd']),
        'notes': s(r['notes']),
    }
    for i, r in enumerate(rows('07_shares_schedule.csv'))
]

# Read straight out of the seed SQL rather than restating any figure here — this
# script is in version control and the numbers deliberately are not.
def settings_from_sql(path='08_supabase_schema_and_seed.sql'):
    with open(os.path.join(SEED, path)) as fh:
        sql = fh.read()
    block = re.search(
        r'insert into settings \(key, value\) values(.*?)on conflict', sql, re.S | re.I
    )
    if not block:
        raise SystemExit(f'no settings block found in {path}')
    return dict(re.findall(r"\('([^']*)',\s*'((?:[^']|'')*)'\)", block.group(1)))


settings = {k: v.replace("''", "'") for k, v in settings_from_sql().items()}


def j(obj):
    return json.dumps(obj, indent=2, ensure_ascii=False)


out = f'''/**
 * The seeded position, generated from the supplied CSVs by scripts/gen-fixture.py.
 * Tests reconcile against this rather than against a hand-typed copy of the data.
 * Ids are stable stand-ins for the uuids Postgres assigns.
 */

import type {{ Dataset }} from '../types';

export const seed: Dataset = {{
  settings: {j(settings)},
  contracts: {j(contracts)},
  budgetLines: {j(lines)},
  invoices: {j(invoices)},
  payments: {j(payments)},
  cashflowEvents: {j(events)},
  phasing: {j(phasing)},
  shares: {j(shares)},
}} as Dataset;
'''

with open('src/lib/seed.fixture.ts', 'w') as fh:
    fh.write(out)

print(f'seed.fixture.ts: {len(lines)} budget lines, {len(invoices)} invoices, {len(events)} events')
