# EventSphere – CM2040 Midterm Project

This project is a full-stack event management platform built using Express.js, EJS, and SQLite. It allows organisers to create and publish events, and attendees to browse and register for those events.

---

## Setup Instructions

### 1. Install Dependencies

Make sure you have Node.js (version 16.x or higher) and npm (version 8.x or higher) installed.

From the root directory of the project, run:

```
npm install
```

### 2. Build the SQLite Database

Depending on your operating system, run one of the following commands to generate the `database.db` file from the schema:

- On Mac or Linux:
```
npm run build-db
```

- On Windows:
```
npm run build-db-win
```

### 3. Start the Application

Once the database is set up, start the server with:

```
npm run start
```

The application will be available at:  
http://localhost:3000

---

## Login Credentials

```
Username = admin
Password = apple

```

These values are used to authenticate access to organiser routes via the login page.

---

## Full List of URLs

All routes listed below are served by the application:

| URL | Description |
|-----|-------------|
| http://localhost:3000/ | Main home page |
| http://localhost:3000/about | About us page |
| http://localhost:3000/login | Organiser login page |
| http://localhost:3000/logout | Logout and destroy session |
| http://localhost:3000/attendee | Attendee home page – shows published events |
| http://localhost:3000/attendee/event/:id | Attendee event booking page (replace :id with event ID) |
| http://localhost:3000/attendee/event/:id/thanks | Thank-you page after booking |
| http://localhost:3000/organiser | Organiser dashboard (requires login) |
| http://localhost:3000/organiser/settings | Site settings page |
| http://localhost:3000/organiser/event/new | Create new event (redirects to edit page) |
| http://localhost:3000/organiser/event/:id/edit | Edit specific event (replace :id with event ID) |
| http://localhost:3000/organiser/event/:id/publish | Publish an event |
| http://localhost:3000/organiser/event/:id/unpublish | Unpublish an event |
| http://localhost:3000/organiser/event/:id/delete | Delete an event |
| http://localhost:3000/organiser/event/:id/attendees | View attendee list for an event |
| http://localhost:3000/users/add-user | Test route: add user form |
| http://localhost:3000/users/list-users | Test route: list users as JSON |

---

## Additional Libraries Used

The following npm packages are used in this project in addition to the default template:

- **express-session** – For managing organiser login sessions  
  https://www.npmjs.com/package/express-session

- **dayjs** – For formatting dates and timestamps  
  https://www.npmjs.com/package/dayjs

- **multer** – For uploading and saving event cover images  
  https://www.npmjs.com/package/multer

- **dotenv** – For loading environment variables from `.env` file  
  https://www.npmjs.com/package/dotenv

---

## Important Notes

- The project must be able to run using only:
  ```
  npm install
  npm run build-db
  npm run start
  ```