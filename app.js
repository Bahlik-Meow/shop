let products = [];
const cart = [];

// Получаем элементы со страницы (теперь они точно есть в HTML)
const catalog = document.getElementById('catalog');
const cartCount = document.getElementById('cart-count');
const cartSum = document.getElementById('cart-sum');
const customerNameInput = document.getElementById('customer-name');
const checkoutBtn = document.getElementById('checkout-btn');

// Отрисовка карточек
function renderProducts() {
    catalog.innerHTML = products.map(p => `
        <div class="card">
            <div class="category">${p.category}</div>
            <h3>${p.title}</h3>
            <div class="price">${Number(p.price).toLocaleString('ru-RU')} ₽</div>
            <div class="stock">В наличии: ${p.stock} шт.</div>
            <button data-id="${p.id}" ${p.stock === 0 ? 'disabled' : ''}>
                ${p.stock === 0 ? 'Нет в наличии' : 'В корзину'}
            </button>
        </div>
    `).join('');
}

// Отрисовка корзины в шапке
function renderCart() {
    cartCount.textContent = cart.length;
    const total = cart.reduce((sum, p) => sum + Number(p.price), 0);
    cartSum.textContent = total.toLocaleString('ru-RU');
}

// Клик по каталогу (добавление в корзину)
catalog.addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    const productId = Number(e.target.dataset.id);
    const product = products.find(p => p.id === productId);
    
    // Проверка, чтобы не добавить больше, чем есть на складе
    const inCart = cart.filter(p => p.id === productId).length;
    if (inCart >= product.stock) {
        alert('На складе больше нет этого товара!');
        return;
    }
    cart.push(product);
    renderCart();
});

// Оформление заказа
checkoutBtn.addEventListener('click', async () => {
    const name = customerNameInput.value.trim();
    if (!name) return alert('Введите имя!');
    if (cart.length === 0) return alert('Корзина пуста!');

    // Группируем товары в корзине по id
    const itemsMap = {};
    cart.forEach(p => { itemsMap[p.id] = (itemsMap[p.id] || 0) + 1; });
    const items = Object.keys(itemsMap).map(id => ({ id: Number(id), quantity: itemsMap[id] }));

    try {
        const response = await fetch('/api/checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customer_name: name, items })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        
        alert(`Заказ №${data.orderId} оформлен! Сумма: ${Number(data.total).toLocaleString('ru-RU')} ₽`);
        cart.length = 0;
        renderCart();
        await loadProducts(); // Обновляем остатки на складе
    } catch (err) {
        alert(err.message);
    }
});

// Загрузка товаров с сервера
async function loadProducts() {
    try {
        const response = await fetch('/api/products');
        if (!response.ok) throw new Error('Ошибка сервера');
        products = await response.json();
        renderProducts();
    } catch (err) {
        catalog.innerHTML = '<p style="padding: 20px;">Не удалось загрузить товары. Проверьте, запущен ли сервер.</p>';
    }
}

// Запускаем при загрузке страницы
loadProducts();