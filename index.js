// Import required modules
const express = require('express');
const app = express();
const port = 3000;

// Load environment variables from .env file
require('dotenv').config();

// Middleware to parse JSON request bodies
app.use(express.json());

// Middleware to parse URL-encoded form data
app.use(express.urlencoded({ extended: true }));

// Set EJS as the view engine and serve static files from the public directory
app.set('view engine', 'ejs');
app.use(express.static(__dirname + '/public'));

// Set up session management with express-session
const session = require('express-session');
app.use(session({
    secret: 'keyboard cat', // Use a secure secret in production
    resave: false,
    saveUninitialized: false
}));

// Initialize SQLite database connection
const sqlite3 = require('sqlite3').verbose();
global.db = new sqlite3.Database('./database.db', function (err) {
    if (err) {
        console.error(err);
        process.exit(1); // Exit if database connection fails
    } else {
        console.log("Database connected");
        global.db.run("PRAGMA foreign_keys=ON"); // Enable foreign key constraints
    }
});

// Define home route to render the main page
app.get('/', (req, res, next) => {
    const query = "SELECT * FROM settings WHERE id = 1"; // Query to get settings
    global.db.get(query, function (err, settings) {
        if (err) {
            next(err); // Pass error to the next middleware
        } else {
            res.render('index.ejs', { settings }); // Render index page with settings
        }
    });
});

// Define login route to render the login page
app.get('/login', (req, res) => {
    res.render('login.ejs', { error: req.query.error === '1' }); // Show error if login failed
});

// Handle login form submission
app.post('/login', (req, res) => {
    const { username, password } = req.body; // Extract username and password from request body

    const validUsername = process.env.ORG_USERNAME; // Get valid username from environment variable
    const validPassword = process.env.ORG_PASSWORD; // Get valid password from environment variable

    // Check if provided credentials are valid
    if (username === validUsername && password === validPassword) {
        req.session.loggedIn = true; // Set session variable for logged-in status
        res.redirect('/organiser'); // Redirect to organiser page
    } else {
        res.redirect('/login?error=1'); // Redirect back to login with error
    }
});

// Define logout route to handle user logout
app.get('/logout', (req, res) => {
    req.session.destroy(() => {
        res.redirect('/'); // Redirect to home after logout
    });
});

// Define about us page route
app.get('/about', (req, res, next) => {
    const query = "SELECT * FROM settings WHERE id = 1"; // Query to get settings
    global.db.get(query, (err, settings) => {
        if (err) return next(err); // Pass error to the next middleware
        res.render('aboutUs.ejs', { settings }); // Render about us page with settings
    });
});

// Import and use user routes
const usersRoutes = require('./routes/users');
app.use('/users', usersRoutes);

// Import and use settings routes for organiser
const settingsRoutes = require('./routes/settings');
app.use('/organiser/settings', settingsRoutes);

// Import authentication middleware and organiser routes
const requireLogin = require('./routes/auth');
const organiserRoutes = require('./routes/organiser');
app.use('/organiser', requireLogin, organiserRoutes); // Protect organiser routes with login requirement

// Import and use attendee routes
const attendeeRoutes = require('./routes/attendee');
app.use('/attendee', attendeeRoutes);

// Start the server and listen on the specified port
app.listen(port, () => {
    console.log(`Example app listening on port ${port}`); // Log server start message
});
