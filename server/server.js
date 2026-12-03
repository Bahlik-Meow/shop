require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');

const app = express();
app.use(cors());
app.use(express.json());

// ЖЕСТКИЙ ПУТЬ К ТВОИМ ФАЙЛАМ (чтобы сервер точно их нашел)
app.use(express.static('C:/Users/azrib/Desktop/shop'));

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

app.post('/api/checkout', async (req, res) => {
    const { customer_name, items } = req.body;
    if (!customer_name || !items || items.length === 0) {
        return res.status(400).json({ error: 'Неверные данные заказа' });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        let total = 0;
        const productDetails = [];

        for (const item of items) {
            const [rows] = await connection.execute(
                'SELECT id, title, price, stock FROM products WHERE id = ? FOR UPDATE', [item.id]
            );
            if (rows.length === 0) throw new Error(`Товар с ID ${item.id} не найден`);
            const product = rows[0];
            if (product.stock < item.quantity) {
                throw new Error(`Недостаточно товара: ${product.title}. В наличии: ${product.stock}`);
            }
            total += Number(product.price) * item.quantity;
            productDetails.push({ ...product, quantity: item.quantity });
        }

        const [orderResult] = await connection.execute(
            'INSERT INTO orders (customer_name, total) VALUES (?, ?)', [customer_name, total]
        );
        const orderId = orderResult.insertId;

        for (const item of productDetails) {
            await connection.execute(
                'INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)',
                [orderId, item.id, item.quantity, item.price]
            );
            await connection.execute(
                'UPDATE products SET stock = stock - ? WHERE id = ?', [item.quantity, item.id]
            );
        }

        await connection.commit();
        res.json({ success: true, orderId, total });
    } catch (err) {
        await connection.rollback();
        res.status(400).json({ error: err.message });
    } finally {
        connection.release();
    }
});

app.listen(process.env.PORT, () => {
    console.log('Сервер запущен: http://localhost:' + process.env.PORT);
});