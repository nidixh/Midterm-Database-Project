/**
 * organiser.js
 */
const express = require('express');
const router = express.Router();
const dayjs = require('dayjs');

const multer = require('multer');
const path = require('path');

// Set up multer to store uploaded images in /public/uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, path.join(__dirname, '../public/uploads'));
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, file.fieldname + '-' + uniqueSuffix + ext);
    }
});

const upload = multer({ storage: storage });

router.get('/', (req, res, next) => {
    const settingsUpdated = req.query.settings_updated === '1';
    const settingsQuery = "SELECT * FROM settings WHERE id = 1";
    const eventsQuery = "SELECT * FROM events ORDER BY event_date ASC";
    const ticketsQuery = "SELECT * FROM ticket_types";
    const published = req.query.published === '1';
    const deleted = req.query.deleted === '1';

    global.db.get(settingsQuery, function (err, settings) {
        if (err) return next(err);

        global.db.all(eventsQuery, function (err, events) {
            if (err) return next(err);

            global.db.all(ticketsQuery, function (err, ticketTypes) {
                if (err) return next(err);

                const ticketMap = {};
                ticketTypes.forEach(ticket => {
                    if (!ticketMap[ticket.event_id]) {
                        ticketMap[ticket.event_id] = [];
                    }
                    ticketMap[ticket.event_id].push(ticket);
                });

                const attendeeCountsQuery = `
  SELECT event_id, ticket_id, SUM(quantity) as used
  FROM attendees
  GROUP BY event_id, ticket_id
`;

                global.db.all(attendeeCountsQuery, (err, attendeeCounts) => {
                    if (err) return next(err);

                    const usedMap = {};
                    attendeeCounts.forEach(row => {
                        if (!usedMap[row.event_id]) usedMap[row.event_id] = {};
                        usedMap[row.event_id][row.ticket_id] = row.used;
                    });

                    events.forEach(event => {
                        event.custom_tickets = ticketMap[event.event_id] || [];

                        const used = usedMap[event.event_id] || {};
                        event.full_used = used["full_price"] || 0;
                        event.concession_used = used["concession"] || 0;

                        event.full_remaining = event.full_price_tickets - event.full_used;
                        event.concession_remaining = event.concession_tickets - event.concession_used;

                        event.custom_tickets.forEach(t => {
                            const usedQty = used[t.ticket_id] || 0;
                            t.used = usedQty;
                            t.remaining = t.quantity - usedQty;
                        });

                        // ✨ NEW LINE for frontend blocking logic
                        event.hasAttendees =
                            (event.full_used + event.concession_used + event.custom_tickets.reduce((acc, t) => acc + t.used, 0)) > 0;
                    });

                    // ANALYTICS BLOCK
                    let analytics = {
                        totalEvents: events.length,
                        draftCount: events.filter(e => e.status === 'draft').length,
                        publishedCount: events.filter(e => e.status === 'published').length,
                        totalRevenue: 0,
                        ticketBreakdown: {
                            full: 0,
                            concession: 0,
                            custom: 0
                        }
                    };

                    events.forEach(event => {
                        analytics.ticketBreakdown.full += event.full_used || 0;
                        analytics.ticketBreakdown.concession += event.concession_used || 0;
                        (event.custom_tickets || []).forEach(t => {
                            analytics.ticketBreakdown.custom += t.used || 0;
                        });

                        // Revenue calculation
                        analytics.totalRevenue +=
                            (event.full_used * event.full_price_amount) +
                            (event.concession_used * event.concession_amount) +
                            event.custom_tickets.reduce((sum, t) => sum + (t.used * t.price), 0);
                    });

                    const draftEvents = events
                        .filter(e => e.status === 'draft')
                        .sort((a, b) => new Date(a.event_date) - new Date(b.event_date));

                    const publishedEvents = events
                        .filter(e => e.status === 'published')
                        .sort((a, b) => new Date(a.event_date) - new Date(b.event_date));

                    res.render('organiser-home.ejs', {
                        settings,
                        draftEvents,
                        publishedEvents,
                        published,
                        deleted,
                        settingsUpdated,
                        formatDate: (date) => dayjs(date).format('YYYY-MM-DD'),
                        formatDateTime: (date) => dayjs(date).format('YYYY-MM-DD HH:mm:ss'),
                        query: req.query,
                        analytics
                    });
                });
            });
        });
    });
});

// POST: Save Site Settings
router.post('/settings', (req, res, next) => {
    const { site_name, site_description } = req.body;
    const dark_mode_enabled = req.body.dark_mode_enabled ? 1 : 0;

    const update = `
        UPDATE settings
        SET site_name = ?, site_description = ?, dark_mode_enabled = ?
        WHERE id = 1
    `;

    global.db.run(update, [site_name, site_description, dark_mode_enabled], function (err) {
        if (err) return next(err);
        res.redirect('/organiser?settings_updated=1');
    });
});

// GET: Create new event and redirect
router.get('/event/new', (req, res, next) => {
    const now = dayjs().format('YYYY-MM-DD');
    const insertQuery = `
        INSERT INTO events 
        (title, description, event_date, full_price_tickets, full_price_amount, concession_tickets, concession_amount, status, created_at) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
        'Untitled Event',
        'Enter event description...',
        now,
        0,
        0,
        0,
        0,
        'draft',
        now
    ];

    global.db.run(insertQuery, params, function (err) {
        if (err) next(err);
        else res.redirect(`/organiser/event/${this.lastID}/edit`);
    });
});

// GET: Edit Event Page
router.get('/event/:id/edit', (req, res, next) => {
    const eventId = req.params.id;

    const eventQuery = "SELECT * FROM events WHERE event_id = ?";
    const ticketsQuery = "SELECT * FROM ticket_types WHERE event_id = ?";
    const promoQuery = "SELECT * FROM promo_codes WHERE event_id = ?";

    global.db.get(eventQuery, [eventId], function (err, event) {
        if (err) return next(err);
        if (!event) return res.status(404).send("Event not found");

        global.db.all(ticketsQuery, [eventId], function (err, ticketTypes) {
            if (err) return next(err);

            global.db.get(promoQuery, [eventId], function (err, promo) {
                if (err) return next(err);

                // ✅ Rename for consistency with EJS field
                if (promo) {
                    promo.discount_percentage = promo.discount_percent;
                }

                res.render('edit-event.ejs', {
                    event,
                    ticketTypes,
                    promo
                });
            });
        });
    });
});

// POST: Save Edits to Event (with promo code)
router.post('/event/:id/edit', upload.single('cover_image'), (req, res, next) => {
    const eventId = req.params.id;
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss');

    const {
        title,
        description,
        event_date,
        end_date,
        start_time,
        end_time,
        format,
        location,
        meeting_link,
        full_price_tickets,
        full_price_amount,
        concession_tickets,
        concession_amount,
        organiser_email,
        promo_code,
        discount_percentage,
        existing_cover_image
    } = req.body;

    // Retain previous image if no new file uploaded
    let cover_image;
    if (req.file) {
        cover_image = `/uploads/${req.file.filename}`;
    } else if (existing_cover_image && existing_cover_image.trim() !== '') {
        cover_image = existing_cover_image;
    } else {
        cover_image = null;
    }

    const updateQuery = `
        UPDATE events
        SET 
            title = ?, description = ?, event_date = ?, end_date = ?, 
            start_time = ?, end_time = ?, format = ?, location = ?, meeting_link = ?, 
            full_price_tickets = ?, full_price_amount = ?, 
            concession_tickets = ?, concession_amount = ?, 
            organiser_email = ?, cover_image = ?, updated_at = ?
        WHERE event_id = ?
    `;

    const params = [
        title,
        description,
        event_date,
        end_date,
        start_time,
        end_time,
        format,
        location,
        meeting_link,
        parseInt(full_price_tickets),
        parseFloat(full_price_amount),
        parseInt(concession_tickets),
        parseFloat(concession_amount),
        organiser_email,
        cover_image,
        now,
        eventId
    ];

    global.db.run(updateQuery, params, function (err) {
        if (err) return next(err);

        // Step 3: Handle dynamic ticket types
        const labels = req.body.ticket_label || [];
        const quantities = req.body.ticket_quantity || [];
        const prices = req.body.ticket_price || [];

        const ticketLabels = Array.isArray(labels) ? labels : [labels];
        const ticketQuantities = Array.isArray(quantities) ? quantities : [quantities];
        const ticketPrices = Array.isArray(prices) ? prices : [prices];

        global.db.run("DELETE FROM ticket_types WHERE event_id = ?", [eventId], function (err) {
            if (err) return next(err);

            const insertQuery = `INSERT INTO ticket_types (event_id, label, quantity, price) VALUES (?, ?, ?, ?)`;

            const insertNext = (i) => {
                if (i >= ticketLabels.length) {
                    // Step 4: Handle promo codes
                    const deletePromo = `DELETE FROM promo_codes WHERE event_id = ?`;
                    global.db.run(deletePromo, [eventId], function (err) {
                        if (err) return next(err);

                        if (promo_code && discount_percentage !== '') {
                            const insertPromo = `
                                INSERT INTO promo_codes (event_id, code, discount_percent, created_at)
                                VALUES (?, ?, ?, ?)
                            `;
                            global.db.run(
                                insertPromo,
                                [eventId, promo_code.trim(), parseFloat(discount_percentage), now],
                                function (err) {
                                    if (err) return next(err);
                                    return res.redirect('/organiser');
                                }
                            );
                        } else {
                            return res.redirect('/organiser');
                        }
                    });
                    return;
                }

                const label = ticketLabels[i];
                const quantity = parseInt(ticketQuantities[i]) || 0;
                const price = parseFloat(ticketPrices[i]) || 0;

                global.db.run(insertQuery, [eventId, label, quantity, price], (err) => {
                    if (err) return next(err);
                    insertNext(i + 1);
                });
            };

            insertNext(0);
        });
    });
});

// GET: Discard draft if untouched
router.get('/event/:id/discard', (req, res, next) => {
    const eventId = req.params.id;

    global.db.get("SELECT * FROM events WHERE event_id = ?", [eventId], function (err, event) {
        if (err) return next(err);

        const isUntouched =
            event &&
            event.title === 'Untitled Event' &&
            event.description === 'Enter event description...' &&
            event.status === 'draft' &&
            event.full_price_tickets === 0 &&
            event.concession_tickets === 0 &&
            event.full_price_amount === 0 &&
            event.concession_amount === 0 &&
            (!event.cover_image || event.cover_image.trim() === '');

        if (isUntouched) {
            global.db.run("DELETE FROM events WHERE event_id = ?", [eventId], function (err) {
                if (err) return next(err);
                return res.redirect('/organiser');
            });
        } else {
            return res.redirect('/organiser');
        }
    });
});

router.get('/event/:id/publish', (req, res, next) => {
    const eventId = req.params.id;
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss'); // with seconds!

    global.db.get("SELECT * FROM events WHERE event_id = ?", [eventId], function (err, event) {
        if (err || !event) return next(err || new Error("Event not found"));

        const title = (event.title || '').trim();
        const description = (event.description || '').trim();
        const hasNoSeats = event.full_price_tickets <= 0 && event.concession_tickets <= 0;

        if (!title || !description || hasNoSeats) {
            return res.redirect('/organiser?publish_error=1');
        }

        const publishQuery = `
            UPDATE events 
            SET status = 'published', published_at = ?, updated_at = ?
            WHERE event_id = ?
        `;

        global.db.run(publishQuery, [now, now, eventId], function (err) {
            if (err) return next(err);
            res.redirect('/organiser?published=1');
        });
    });
});

router.get('/event/:id/unpublish', (req, res, next) => {
    const eventId = req.params.id;
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss');

    // Step 1: Check if there are any attendees
    const countQuery = `SELECT COUNT(*) AS total FROM attendees WHERE event_id = ?`;
    global.db.get(countQuery, [eventId], (err, row) => {
        if (err) return next(err);

        if (row.total > 0) {
            // Redirect with unpublish error
            return res.redirect('/organiser?unpublish_error=1');
        }

        // Step 2: Proceed to unpublish
        const updateQuery = `
            UPDATE events 
            SET status = 'draft', published_at = NULL, updated_at = ?
            WHERE event_id = ?
        `;

        global.db.run(updateQuery, [now, eventId], function (err) {
            if (err) return next(err);
            res.redirect('/organiser?unpublished=1');
        });
    });
});

// GET: Delete an Event
router.get('/event/:id/delete', (req, res, next) => {
    const eventId = req.params.id;

    // Delete attendees first
    global.db.run("DELETE FROM attendees WHERE event_id = ?", [eventId], function (err) {
        if (err) return next(err);

        // Then delete ticket types
        global.db.run("DELETE FROM ticket_types WHERE event_id = ?", [eventId], function (err) {
            if (err) return next(err);

            // Then delete promo codes
            global.db.run("DELETE FROM promo_codes WHERE event_id = ?", [eventId], function (err) {
                if (err) return next(err);

                // Then delete the event itself
                global.db.run("DELETE FROM events WHERE event_id = ?", [eventId], function (err) {
                    if (err) return next(err);
                    res.redirect('/organiser?deleted=1');
                });
            });
        });
    });
});

// GET: View Attendees
router.get('/event/:id/attendees', (req, res, next) => {
    const eventId = req.params.id;

    const eventQuery = `SELECT * FROM events WHERE event_id = ?`;
    const countQuery = `
      SELECT ticket_id, SUM(quantity) as used
      FROM attendees
      WHERE event_id = ?
      GROUP BY ticket_id
    `;
    const attendeesQuery = `
      SELECT attendee_id, name, email, ticket_id, quantity, registered_at
      FROM attendees
      WHERE event_id = ?
      ORDER BY registered_at DESC
    `;
    const ticketTypesQuery = `SELECT * FROM ticket_types WHERE event_id = ?`;

    global.db.get(eventQuery, [eventId], (err, event) => {
        if (err) return next(err);
        if (!event) return res.status(404).send("Event not found");

        global.db.all(countQuery, [eventId], (err, counts) => {
            if (err) return next(err);

            const usedMap = {};
            counts.forEach(r => usedMap[r.ticket_id] = r.used || 0);

            // full & concession
            event.standard_registered = usedMap["full_price"] || 0;
            event.student_registered = usedMap["concession"] || 0;
            event.remaining_standard = event.full_price_tickets - event.standard_registered;
            event.remaining_student = event.concession_tickets - event.student_registered;

            // load custom tickets
            global.db.all(ticketTypesQuery, [eventId], (err, types) => {
                if (err) return next(err);

                event.custom_tickets = types.map(t => ({
                    ...t,
                    used: usedMap[t.ticket_id] || 0,
                    remaining: t.quantity - (usedMap[t.ticket_id] || 0)
                }));

                global.db.all(attendeesQuery, [eventId], (err, attendees) => {
                    if (err) return next(err);

                    // Attach readable ticket labels
                    attendees.forEach(att => {
                        if (att.ticket_id === 'full_price') {
                            att.ticket_label = 'Full Price';
                        } else if (att.ticket_id === 'concession') {
                            att.ticket_label = 'Concession';
                        } else {
                            const match = event.custom_tickets.find(t => String(t.ticket_id) === att.ticket_id);
                            att.ticket_label = match ? match.label : `ID ${att.ticket_id}`;
                        }
                    });

                    attendees.forEach(att => {
                        if (att.ticket_id === 'full_price') {
                            att.ticket_label = 'Full Price';
                        } else if (att.ticket_id === 'concession') {
                            att.ticket_label = 'Concession';
                        } else {
                            const match = event.custom_tickets.find(t => String(t.ticket_id) === att.ticket_id);
                            att.ticket_label = match ? match.label : `ID ${att.ticket_id}`;
                        }
                    });

                    // 💰 Revenue summary
                    let revenueMap = {
                        full_price: 0,
                        concession: 0,
                        total: 0,
                        customBreakdown: {} // { [label]: revenue }
                    };

                    attendees.forEach(att => {
                        const qty = att.quantity || 0;

                        if (att.ticket_id === 'full_price') {
                            revenueMap.full_price += qty * event.full_price_amount;
                        } else if (att.ticket_id === 'concession') {
                            revenueMap.concession += qty * event.concession_amount;
                        } else {
                            const ticket = event.custom_tickets.find(t => String(t.ticket_id) === att.ticket_id);
                            if (ticket) {
                                const label = ticket.label;
                                const earned = qty * ticket.price;
                                revenueMap.customBreakdown[label] = (revenueMap.customBreakdown[label] || 0) + earned;
                            }
                        }
                    });

                    revenueMap.total =
                        revenueMap.full_price +
                        revenueMap.concession +
                        Object.values(revenueMap.customBreakdown).reduce((a, b) => a + b, 0);

                    res.render('event-attendees.ejs', {
                        event,
                        attendees,
                        revenueMap
                    });
                });
            });
        });
    });
});

// GET: Delete an attendee
router.get('/event/:event_id/attendee/:attendee_id/delete', (req, res, next) => {
    const { event_id, attendee_id } = req.params;

    global.db.run(`
        DELETE FROM attendees 
        WHERE attendee_id = ? AND event_id = ?
    `, [attendee_id, event_id], function (err) {
        if (err) return next(err);
        res.redirect(`/organiser/event/${event_id}/attendees`);
    });
});

module.exports = router;
