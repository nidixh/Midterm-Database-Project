/**
 * settings.js
 */
const express = require('express');
const router = express.Router();

/**
 * GET Site Settings Page
 */
router.get('/', (req, res, next) => {
    const query = "SELECT * FROM settings WHERE id = 1";
    global.db.get(query, function (err, settings) {
        if (err) {
            next(err);
        } else {
            const success = req.query.success === '1'; // Check if ?success=1 exists
            res.render('settings.ejs', { settings, success });
        }
    });
});

/**
 * POST: Save updated settings
 */
router.post('/', (req, res, next) => {
    const query = "UPDATE settings SET site_name = ?, site_description = ? WHERE id = 1";
    const params = [req.body.site_name, req.body.site_description];

    global.db.run(query, params, function (err) {
        if (err) {
            next(err);
        } else {
            res.redirect('/organiser?settings_updated=1');
        }
    });
});

module.exports = router;
