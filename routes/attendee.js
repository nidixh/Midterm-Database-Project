/**
 * attendee.js
 */
const express = require('express');
const router = express.Router();
const dayjs = require('dayjs');

/**
 * GET: Attendee homepage
 */
router.get('/', (req, res, next) => {
    const settingsQuery = "SELECT * FROM settings WHERE id = 1";
    const searchTerm = req.query.search ? `%${req.query.search.toLowerCase()}%` : null;

    global.db.get(settingsQuery, (err, settings) => {
        if (err) return next(err);

        let eventsQuery = `SELECT * FROM events WHERE status = 'published'`;
        const params = [];

        if (searchTerm) {
            eventsQuery += ` AND LOWER(title) LIKE ?`;
            params.push(searchTerm);
        }

        eventsQuery += ` ORDER BY event_date ASC`;

        global.db.all(eventsQuery, params, (err, events) => {
            if (err) return next(err);
            if (events.length === 0) {
                return res.render('attendee-home.ejs', {
                    settings,
                    events,
                    formatDate: d => dayjs(d).format('YYYY-MM-DD'),
                    search: req.query.search || ''
                });
            }

            const ids = events.map(e => e.event_id);
            const ph = ids.map(_ => '?').join(',');

            const countsQ = `
        SELECT event_id, ticket_id, SUM(quantity) AS used
        FROM attendees
        WHERE event_id IN (${ph})
        GROUP BY event_id, ticket_id
      `;
            const customQ = `
        SELECT * FROM ticket_types
        WHERE event_id IN (${ph})
      `;

            global.db.all(countsQ, ids, (err, counts) => {
                if (err) return next(err);

                const usedMap = {};
                counts.forEach(r => {
                    usedMap[r.event_id] = usedMap[r.event_id] || {};
                    usedMap[r.event_id][r.ticket_id] = r.used || 0;
                });

                global.db.all(customQ, ids, (err, rows) => {
                    if (err) return next(err);

                    const ticketMap = {};
                    rows.forEach(t => {
                        ticketMap[t.event_id] = ticketMap[t.event_id] || [];
                        ticketMap[t.event_id].push(t);
                    });

                    events.forEach(evt => {
                        const used = usedMap[evt.event_id] || {};
                        const brkd = [];

                        if (evt.full_price_tickets > 0) {
                            brkd.push({
                                ticket_id: 'full_price',
                                label: 'Full Price',
                                price: evt.full_price_amount,
                                quantity: evt.full_price_tickets,
                                remaining: evt.full_price_tickets - (used['full_price'] || 0)
                            });
                        }
                        if (evt.concession_tickets > 0) {
                            brkd.push({
                                ticket_id: 'concession',
                                label: 'Concession',
                                price: evt.concession_amount,
                                quantity: evt.concession_tickets,
                                remaining: evt.concession_tickets - (used['concession'] || 0)
                            });
                        }
                        (ticketMap[evt.event_id] || []).forEach(t => {
                            brkd.push({
                                ticket_id: String(t.ticket_id),
                                label: t.label,
                                price: t.price,
                                quantity: t.quantity,
                                remaining: t.quantity - (used[t.ticket_id] || 0)
                            });
                        });

                        evt.breakdown = brkd;
                    });

                    res.render('attendee-home.ejs', {
                        settings,
                        events,
                        formatDate: d => dayjs(d).format('YYYY-MM-DD'),
                        search: req.query.search || ''
                    });
                });
            });
        });
    });
});

/**
 * GET: Registration page with all ticket types
 */
router.get('/event/:id', (req, res, next) => {
    const eventId = req.params.id;
    const eventQ = `SELECT * FROM events WHERE event_id = ?`;
    const countQ = `
    SELECT ticket_id, SUM(quantity) AS used
    FROM attendees
    WHERE event_id = ?
    GROUP BY ticket_id
  `;
    const customQ = `SELECT * FROM ticket_types WHERE event_id = ?`;

    global.db.get(eventQ, [eventId], (err, event) => {
        if (err || !event || event.status !== 'published')
            return res.status(404).send("Event not found");

        global.db.all(countQ, [eventId], (err, usedRows) => {
            if (err) return next(err);

            const usedMap = {};
            usedRows.forEach(r => usedMap[r.ticket_id] = r.used || 0);

            global.db.all(customQ, [eventId], (err, custom) => {
                if (err) return next(err);

                const options = [];

                if (event.full_price_tickets > 0) {
                    options.push({
                        ticket_id: 'full_price',
                        label: 'Full Price',
                        price: event.full_price_amount,
                        quantity: event.full_price_tickets,
                        remaining: event.full_price_tickets - (usedMap['full_price'] || 0)
                    });
                }
                if (event.concession_tickets > 0) {
                    options.push({
                        ticket_id: 'concession',
                        label: 'Concession',
                        price: event.concession_amount,
                        quantity: event.concession_tickets,
                        remaining: event.concession_tickets - (usedMap['concession'] || 0)
                    });
                }
                custom.forEach(t => {
                    options.push({
                        ticket_id: String(t.ticket_id),
                        label: t.label,
                        price: t.price,
                        quantity: t.quantity,
                        remaining: t.quantity - (usedMap[t.ticket_id] || 0)
                    });
                });

                res.render('attendee-event.ejs', {
                    event,
                    tickets: options,
                    formatDate: dt => new Date(dt).toDateString(),
                    error: null
                });
            });
        });
    });
});

/**
 * POST: Register for selected tickets
 */
router.post('/event/:id/register', (req, res, next) => {
    const eventId = req.params.id;
    const { name, email, ticket_quantities = {}, promo_applied, applied_code } = req.body;

    const eventQ = `SELECT * FROM events WHERE event_id = ?`;
    const countQ = `
    SELECT ticket_id, SUM(quantity) AS used
    FROM attendees
    WHERE event_id = ?
    GROUP BY ticket_id
  `;
    const customQ = `SELECT * FROM ticket_types WHERE event_id = ?`;

    global.db.get(eventQ, [eventId], (err, event) => {
        if (err || !event || event.status !== 'published')
            return res.status(404).send("Event not found");

        global.db.all(countQ, [eventId], (err, usedRows) => {
            if (err) return next(err);
            const usedMap = {};
            usedRows.forEach(r => usedMap[r.ticket_id] = r.used || 0);

            global.db.all(customQ, [eventId], (err, custom) => {
                if (err) return next(err);

                // Build the list of all ticket options with labels
                const all = [];
                if (event.full_price_tickets > 0) {
                    all.push({
                        ticket_id: 'full_price',
                        label: 'Full Price',
                        remaining: event.full_price_tickets - (usedMap['full_price'] || 0)
                    });
                }
                if (event.concession_tickets > 0) {
                    all.push({
                        ticket_id: 'concession',
                        label: 'Concession',
                        remaining: event.concession_tickets - (usedMap['concession'] || 0)
                    });
                }
                custom.forEach(t => {
                    all.push({
                        ticket_id: String(t.ticket_id), 
                        label: t.label,
                        remaining: t.quantity - (usedMap[String(t.ticket_id)] || 0)
                    });
                });

                // Filter selected
                const selected = all
                    .map(t => ({
                        ...t,
                        quantity: parseInt(ticket_quantities[t.ticket_id]) || 0
                    }))
                    .filter(t => t.quantity > 0);

                if (selected.length === 0) {
                    return res.render('attendee-event.ejs', {
                        event,
                        tickets: all,
                        error: "❗ Please select at least one ticket.",
                        formatDate: dt => new Date(dt).toDateString()
                    });
                }

                const over = selected.find(t => t.quantity > t.remaining);
                if (over) {
                    return res.render('attendee-event.ejs', {
                        event,
                        tickets: all,
                        error: `❌ Not enough "${over.label}" tickets left.`,
                        formatDate: dt => new Date(dt).toDateString()
                    });
                }

                // Insert in sequence, using the label-based ticket_id
                function insertNext(i) {
                    if (i >= selected.length) {
                        req.session.last_email = email;
                        req.session.promoCodeUsed = (promo_applied === 'true');
                        req.session.appliedCode = applied_code || null;
                        return req.session.save(err => {
                            if (err) return next(err);
                            res.redirect(`/attendee/event/${eventId}/thanks`);
                        });
                    }

                    const t = selected[i];
                    const upsertQuery = `
  INSERT INTO attendees (event_id, ticket_id, name, email, quantity, registered_at)
  VALUES (?, ?, ?, ?, ?, datetime('now','localtime'))
  ON CONFLICT(event_id, email, ticket_id) DO UPDATE SET
    quantity = excluded.quantity,
    registered_at = excluded.registered_at
`;

                    global.db.run(
                        upsertQuery,
                        [eventId, t.ticket_id, name, email, t.quantity],
                        err => {
                            if (err) return next(err);
                            insertNext(i + 1);
                        }
                    );
                }

                insertNext(0);
            });
        });
    });
});

/**
 * POST: Validate promo code
 */
router.post('/event/:id/validate-promo', (req, res) => {
    const eventId = req.params.id;
    const code = (req.body.code || '').trim().toUpperCase();

    global.db.get(
        `SELECT discount_percent
       FROM promo_codes
      WHERE event_id = ? AND UPPER(code) = ?`,
        [eventId, code],
        (err, promo) => {
            if (err) return res.status(500).json({ valid: false });
            if (!promo) return res.json({ valid: false });
            res.json({ valid: true, discount_percent: promo.discount_percent });
        }
    );
});

/**
 * GET: Thank-you page
 */
router.get('/event/:id/thanks', (req, res, next) => {
    const eventId = req.params.id;
    const email = req.session.last_email;
    const promoUsed = req.session.promoCodeUsed === true;
    const appliedCode = req.session.appliedCode;

    if (!email) return res.redirect('/attendee');

    global.db.get(
        `SELECT * FROM events WHERE event_id = ?`,
        [eventId],
        (err, event) => {
            if (err || !event) return next(err || new Error("Event not found"));

            global.db.all(
                `SELECT ticket_id, name, email, quantity, registered_at
           FROM attendees
          WHERE event_id = ? AND LOWER(email)=LOWER(?)
          ORDER BY registered_at DESC`,
                [eventId, email],
                (err, rows) => {
                    if (err) return next(err);
                    if (!rows.length) return res.redirect('/attendee');

                    // group by timestamp, pick the newest batch
                    const time0 = rows[0].registered_at;
                    const batch = rows.filter(r => r.registered_at === time0);

                    // load ticket defs
                    global.db.all(
                        `SELECT * FROM ticket_types WHERE event_id = ?`,
                        [eventId],
                        (err, defs) => {
                            if (err) return next(err);

                            // maybe load promo
                            function _render(promo) {
                                // build a map label/price
                                const map = {
                                    full_price: { label: "Full Price", price: event.full_price_amount },
                                    concession: { label: "Concession", price: event.concession_amount }
                                };
                                defs.forEach(d => {
                                    map[String(d.ticket_id)] = { label: d.label, price: d.price };
                                });

                                // receipt lines
                                const receipts = batch.map(r => {
                                    const def = map[r.ticket_id] || { label: "Unknown", price: 0 };
                                    return {
                                        label: def.label,
                                        quantity: r.quantity,
                                        price: def.price,
                                        subtotal: r.quantity * def.price
                                    };
                                });

                                const subtotal = receipts.reduce((s, x) => s + x.subtotal, 0);
                                const discount = promo ? subtotal * (promo.discount_percent / 100) : 0;
                                const total = subtotal - discount;

                                res.render('attendee-thanks.ejs', {
                                    event,
                                    attendee: {
                                        name: batch[0].name,
                                        email,
                                        registered_at: time0
                                    },
                                    tickets: receipts,
                                    subtotal,
                                    discount,
                                    total,
                                    promo // null if none applied
                                });
                            }

                            if (promoUsed && appliedCode) {
                                global.db.get(
                                    `SELECT * FROM promo_codes WHERE event_id=? AND UPPER(code)=UPPER(?)`,
                                    [eventId, appliedCode],
                                    (err, promo) => {
                                        if (err) return next(err);
                                        _render(promo);
                                    }
                                );
                            } else {
                                _render(null);
                            }
                        }
                    );
                }
            );
        }
    );
});

module.exports = router;
