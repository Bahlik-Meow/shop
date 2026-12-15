require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
app.use(cors());
app.use(express.json());

// Жесткий путь к папке shop (чтобы работал и admin.html)
app.use(express.static('C:/Users/azrib/Desktop/shop'));

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10
});

// ---------- Проверка токена ----------
function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Требуется авторизация' });
    const token = authHeader.split(' ')[1];
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) return res.status(401).json({ error: 'Неверный токен' });
        req.user = user;
        next();
    });
}

function isAdmin(req, res, next) {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Доступ запрещён' });
    next();
}

// ---------- Товары ----------
app.get('/api/products', async (req, res) => {
    try {
        const [rows] = await pool.execute(
            `SELECT p.id, p.title, p.price, p.stock, c.name AS category
             FROM products p JOIN categories c ON c.id = p.category_id ORDER BY p.id`
        );
        res.json(rows);
    } catch (err) { res.status(500).json({ error: 'Ошибка сервера' }); }
});

app.get('/api/categories', async (req, res) => {
    try {
        const [rows] = await pool.execute('SELECT id, name FROM categories ORDER BY id');
        res.json(rows);
    } catch (err) { res.status(500).json({ error: 'Ошибка сервера' }); }
});

// ---------- Регистрация и вход ----------
app.post('/api/register', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email и пароль обязательны' });
    try {
        const hash = await bcrypt.hash(password, 10);
        const [result] = await pool.execute(
            'INSERT INTO users (email, password_hash) VALUES (?, ?)', [email, hash]
        );
        res.status(201).json({ id: result.insertId, email });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Пользователь уже существует' });
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email и пароль обязательны' });
    try {
        const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
        if (rows.length === 0) return res.status(401).json({ error: 'Неверный email или пароль' });
        const user = rows[0];
        const ok = await bcrypt.compare(password, user.password_hash);
        if (!ok) return res.status(401).json({ error: 'Неверный email или пароль' });

        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            process.env.JWT_SECRET, { expiresIn: '24h' }
        );
        res.json({ token, user: { id: user.id, email: user.email, role: user.role } });
    } catch (err) { res.status(500).json({ error: 'Ошибка сервера' }); }
});

// ---------- Оформление заказа ----------
app.post('/api/checkout', authenticateToken, async (req, res) => {
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'Некорректные данные' });

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        let total = 0;
        for (const item of items) {
            const [found] = await conn.execute(
                'SELECT id, title, price, stock FROM products WHERE id = ? FOR UPDATE', [item.id]
            );
            if (found.length === 0) throw new Error('Товар не найден');
            const product = found[0];
            if (product.stock < item.quantity) throw new Error('Недостаточно товара: ' + product.title);
            total += Number(product.price) * item.quantity;
        }

        const [order] = await conn.execute(
            'INSERT INTO orders (customer_name, total, user_id) VALUES (?, ?, ?)',
            [req.user.email, total, req.user.id]
        );
        for (const item of items) {
            await conn.execute(
                'INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)',
                [order.insertId, item.id, item.quantity, item.price]
            );
            await conn.execute('UPDATE products SET stock = stock - ? WHERE id = ?', [item.quantity, item.id]);
        }
        await conn.commit();
        res.status(201).json({ orderId: order.insertId, total });
    } catch (err) {
        await conn.rollback();
        res.status(400).json({ error: err.message });
    } finally { conn.release(); }
});

// ---------- АДМИНКА: добавление, изменение, удаление ----------
// Добавить товар
app.post('/api/products', authenticateToken, isAdmin, async (req, res) => {
    const { title, price, stock, category_id } = req.body;
    try {
        const [result] = await pool.execute(
            'INSERT INTO products (title, price, stock, category_id) VALUES (?, ?, ?, ?)',
            [title, price, stock, category_id]
        );
        res.status(201).json({ id: result.insertId });
    } catch (err) { res.status(400).json({ error: err.message }); }
});

// Изменить товар
app.put('/api/products/:id', authenticateToken, isAdmin, async (req, res) => {
    const { title, price, stock, category_id } = req.body;
    try {
        await pool.execute(
            'UPDATE products SET title = ?, price = ?, stock = ?, category_id = ? WHERE id = ?',
            [title, price, stock, category_id, req.params.id]
        );
        res.json({ success: true });
    } catch (err) { res.status(400).json({ error: err.message }); }
});

// Удалить товар
app.delete('/api/products/:id', authenticateToken, isAdmin, async (req, res) => {
    try {
        await pool.execute('DELETE FROM products WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(400).json({ error: err.message }); }
});

app.listen(process.env.PORT, () => {
    console.log('Сервер запущен: http://localhost:' + process.env.PORT);
});