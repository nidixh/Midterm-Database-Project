-- Enable foreign key constraints
PRAGMA foreign_keys=ON;

BEGIN TRANSACTION;

-- ============================
-- Site Settings Table
-- ============================
CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    site_name TEXT NOT NULL,
    site_description TEXT NOT NULL
);

-- Insert default site name/description
INSERT INTO settings (id, site_name, site_description)
VALUES (1, 'EventSphere', 'Host and join events that matter');

-- ============================
-- Events Table
-- ============================
CREATE TABLE IF NOT EXISTS events (
    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    event_date TEXT NOT NULL,         -- Format: YYYY-MM-DD
    end_date TEXT,                    -- Format: YYYY-MM-DD
    start_time TEXT,                  -- Format: HH:MM
    end_time TEXT,                    -- Format: HH:MM
    format TEXT CHECK(format IN ('in_person', 'online', 'hybrid')),
    location TEXT,
    meeting_link TEXT,
    full_price_tickets INTEGER DEFAULT 0,
    full_price_amount REAL DEFAULT 0,
    concession_tickets INTEGER DEFAULT 0,
    concession_amount REAL DEFAULT 0,
    organiser_email TEXT,
    cover_image TEXT,
    status TEXT CHECK(status IN ('draft', 'published')) NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL,
    updated_at TEXT,
    published_at TEXT
);

-- ============================
-- Bookings Table
-- ============================
CREATE TABLE IF NOT EXISTS bookings (
    booking_id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    attendee_name TEXT NOT NULL,
    full_price_qty INTEGER DEFAULT 0,
    concession_qty INTEGER DEFAULT 0,
    booking_time TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(event_id)
);

-- ============================
-- Ticket Types Table (Dynamic)
-- ============================
CREATE TABLE IF NOT EXISTS ticket_types (
    ticket_id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    label TEXT NOT NULL,
    quantity INTEGER DEFAULT 0,
    price REAL DEFAULT 0,
    FOREIGN KEY (event_id) REFERENCES events(event_id)
);

-- ============================
-- Attendees Table (Updated)
-- ============================
CREATE TABLE IF NOT EXISTS attendees (
    attendee_id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    ticket_id TEXT NOT NULL, -- can be 'full_price', 'concession', or ticket_types.ticket_id
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    quantity INTEGER DEFAULT 1,
    registered_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(event_id),
    UNIQUE(event_id, email, ticket_id)
);

CREATE TABLE IF NOT EXISTS promo_codes (
    promo_id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    code TEXT NOT NULL,
    discount_percent INTEGER CHECK(discount_percent >= 1 AND discount_percent <= 100),
    created_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(event_id),
    UNIQUE (event_id, code) -- ✅ enforce unique promo per event only
);

COMMIT;