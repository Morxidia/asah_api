PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ingredients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  unit TEXT NOT NULL CHECK (unit IN ('g', 'ml', 'pcs')),
  stock NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (stock >= 0),
  alert_threshold NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (alert_threshold >= 0)
);

CREATE TABLE IF NOT EXISTS store (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  location TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ingredients_prices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
  store_id INTEGER NOT NULL REFERENCES store(id) ON DELETE CASCADE,
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  is_preferred INTEGER NOT NULL DEFAULT 0 CHECK (is_preferred IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (ingredient_id, store_id)
);

CREATE TABLE IF NOT EXISTS "order" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ordered', 'completed', 'cancelled')),
  estimated_total NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (estimated_total >= 0),
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES "order"(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  store_id INTEGER NOT NULL REFERENCES store(id) ON DELETE RESTRICT,
  qty_ordered NUMERIC(10, 2) NOT NULL CHECK (qty_ordered > 0),
  estimated_unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (estimated_unit_price >= 0),
  is_checked INTEGER NOT NULL DEFAULT 0 CHECK (is_checked IN (0, 1))
);

CREATE TABLE IF NOT EXISTS stock_in (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER REFERENCES "order"(id) ON DELETE SET NULL,
  date TEXT NOT NULL,
  total_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS stock_in_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stock_id INTEGER NOT NULL REFERENCES stock_in(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  store_id INTEGER NOT NULL REFERENCES store(id) ON DELETE RESTRICT,
  qty_added NUMERIC(10, 2) NOT NULL CHECK (qty_added > 0),
  price_paid NUMERIC(12, 2) NOT NULL CHECK (price_paid >= 0)
);

CREATE TABLE IF NOT EXISTS daily_kitchen (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed'))
);

CREATE TABLE IF NOT EXISTS daily_detail (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  daily_kitchen_id INTEGER NOT NULL REFERENCES daily_kitchen(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  carryover_from_yesterday NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (carryover_from_yesterday >= 0),
  warehouse_taken NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (warehouse_taken >= 0),
  end_of_day_leftover NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (end_of_day_leftover >= 0),
  actual_used NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (actual_used >= 0),
  UNIQUE (daily_kitchen_id, ingredient_id)
);
