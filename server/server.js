require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const path = require('path'); // Добавили для работы с путями

const app = express();
app.use(cors());
app.use(express.json());

// ЭТА СТРОКА ГОВОРИТ СЕРВЕРУ ОТДАВАТЬ ФАЙЛЫ ИЗ ПАПКИ НА УРОВЕНЬ ВЫШЕ (index.html, app.js и т.д.)
app.use(express.static(path.join(__dirname, '../')));

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10
});

app.get('/api/products', async (req, res) => {
    try {
        const [rows] = await pool.execute(
            `SELECT p.id, p.title, p.price, p.stock, c.name AS category
             FROM products p
             JOIN categories c ON c.id = p.category_id
             ORDER BY p.id`
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Маршрут для категорий (из прошлого задания)
app.get('/api/categories', async (req, res) => {
    try {
        const [rows] = await pool.execute(
            'SELECT id, name FROM categories ORDER BY id'
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

app.listen(process.env.PORT, () => {
    console.log('Сервер запущен: http://localhost:' + process.env.PORT);
});