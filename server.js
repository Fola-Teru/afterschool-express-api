const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const path = require('path');

const app = express();

// logger middleware: runs for every request
app.use((req, res, next) => {
  console.log(new Date().toISOString() + ' | ' + req.method + ' ' + req.url);
  res.on('finish', () => console.log('   -> status ' + res.statusCode));
  next();
});

// read JSON sent in request bodies
app.use(express.json());

// CORS: lets the GitHub Pages front end call this server
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS,POST,PUT,DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'Origin, Accept, X-Requested-With, Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// static image middleware: serves files from the images folder
app.use('/images', express.static(path.join(__dirname, 'images')));

// if no file matched, express.static passes the request on to here
app.use('/images', (req, res) => {
  res.status(404).send({ error: 'Image not found: ' + req.url });
});

// connect to MongoDB Atlas (string comes from an environment variable)
const uri = process.env.MONGODB_URI;
const client = new MongoClient(uri);
let db;

async function startServer() {
  try {
    await client.connect();
    console.log('Connected successfully to MongoDB');
    db = client.db('afterschool');

    // root route, so the API visibly works in a browser
    app.get('/', (req, res) => {
      res.send('After-school API is running. Try /lessons');
    });

    // the next steps (logger, images, routes) go here, before app.listen

    const port = process.env.PORT || 3000;
    app.listen(port, () => console.log('Server running on port ' + port));
  } catch (err) {
    console.error('MongoDB connection failed:', err);
  }
}

startServer();