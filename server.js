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

    // return all lessons as JSON
    app.get('/lessons', async (req, res, next) => {
      try {
        const lessons = await db.collection('lesson').find({}).toArray();
        res.send(lessons);
      } catch (err) {
        next(err);
      }
    });

    // save a new order
    app.post('/orders', async (req, res, next) => {
      try {
        const result = await db.collection('order').insertOne(req.body);
        res.status(201).send({ msg: 'success', insertedId: result.insertedId });
      } catch (err) {
        next(err);
      }
    });

    // update any field of one lesson
    app.put('/lessons/:id', async (req, res, next) => {
      try {
        if (!ObjectId.isValid(req.params.id)) {
          return res.status(400).send({ msg: 'Invalid ObjectId' });
        }
        const result = await db.collection('lesson').updateOne(
          { _id: new ObjectId(req.params.id) },
          { $set: req.body }
        );
        res.send(result.matchedCount === 1 ? { msg: 'success' } : { msg: 'error' });
      } catch (err) {
        next(err);
      }
    });

    // search lessons by topic, location, price or spaces
    app.get('/search', async (req, res, next) => {
      try {
        const q = (req.query.q || '').trim();
        if (!q) {
          return res.send(await db.collection('lesson').find({}).toArray());
        }
        // escape special characters so the text is treated literally
        const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const lessons = await db.collection('lesson').find({
          $or: [
            { topic: { $regex: safe, $options: 'i' } },
            { location: { $regex: safe, $options: 'i' } },
            { $expr: { $regexMatch: { input: { $toString: '$price' }, regex: safe } } },
            { $expr: { $regexMatch: { input: { $toString: '$space' }, regex: safe } } }
          ]
        }).toArray();
        res.send(lessons);
      } catch (err) {
        next(err);
      }
    });

    // number of spaces already purchased for one lesson
    app.get('/enrolment/:lessonid', async (req, res, next) => {
      try {
        const id = req.params.lessonid;
        if (!ObjectId.isValid(id)) {
          return res.status(400).send({ msg: 'Invalid lesson id' });
        }
        const lesson = await db.collection('lesson').findOne({ _id: new ObjectId(id) });
        if (!lesson) {
          return res.status(404).send({ msg: 'Lesson not found' });
        }

        // orders that include this lesson
        const orders = await db.collection('order').find({ 'items.lessonId': id }).toArray();

        let enrolment = 0;
        for (let i = 0; i < orders.length; i++) {
          for (let j = 0; j < orders[i].items.length; j++) {
            if (orders[i].items[j].lessonId === id) {
              enrolment += orders[i].items[j].spaces;
            }
          }
        }
        res.send({ lessonId: id, topic: lesson.topic, enrolment: enrolment });
      } catch (err) {
        next(err);
      }
    });

    // list all teachers
    app.get('/teachers', async (req, res, next) => {
      try {
        res.send(await db.collection('teacher').find({}).toArray());
      } catch (err) {
        next(err);
      }
    });

    // all lessons taught by one teacher
    app.get('/teachers/:id/lessons', async (req, res, next) => {
      try {
        if (!ObjectId.isValid(req.params.id)) {
          return res.status(400).send({ msg: 'Invalid teacher id' });
        }
        const teacher = await db.collection('teacher').findOne({ _id: new ObjectId(req.params.id) });
        if (!teacher) {
          return res.status(404).send({ msg: 'Teacher not found' });
        }
        const lessons = await db.collection('lesson')
          .find({ _id: { $in: teacher.lessonIds } }).toArray();
        res.send(lessons);
      } catch (err) {
        next(err);
      }
    });

    // error handler
    app.use((err, req, res, next) => {
      console.error(err);
      res.status(500).send({ error: 'Server error' });
    });

    const port = process.env.PORT || 3000;
    app.listen(port, () => console.log('Server running on port ' + port));
  } catch (err) {
    console.error('MongoDB connection failed:', err);
  }
}

startServer();