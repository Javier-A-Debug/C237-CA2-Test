const express = require('express');
const mysql = require('mysql2');
const session = require('express-session');
const flash = require('connect-flash');

const app = express();

// Database connection
const db = mysql.createConnection({
    host: 'c237-marlina-mysql.mysql.database.azure.com',
    user: 'c237_009',
    password: 'c237009@2026!',
    database: 'C237_009_team2_resellvault',
    ssl: { rejectUnauthorized: false }
});

db.connect((err) => {
    if (err) {
        console.error('Database connection failed:', err);
        process.exit(1);
    }
    console.log('Connected to database');
});

app.use(express.urlencoded({ extended: false }));
app.use(express.static('public'));

app.use(session({
    secret: 'secret',
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 } // 1 week
}));

app.use(flash());
app.set('view engine', 'ejs');

// Middleware
const checkAuthenticated = (req, res, next) => {
    if (req.session.user) return next();
    req.flash('error', 'Please log in to view this resource');
    res.redirect('/login');
};

const checkRole = (role) => {
    return (req, res, next) => {
        if (req.session.user && req.session.user.role === role) {
            return next();
        }
        req.flash('error', 'Access denied');
        res.redirect('/dashboard');
    };
};

// Routes
app.get('/', (req, res) => {
    res.render('index', { 
        user: req.session.user, 
        messages: req.flash('success'), 
        errors: req.flash('error') 
    });
});

// Registration
app.get('/register', (req, res) => {
    res.render('register', { 
        user: req.session.user, 
        errors: req.flash('error'), 
        formData: req.flash('formData')[0], 
        messages: req.flash('success') 
    });
});

app.post('/register', (req, res) => {
    const { username, email, password, address, contact, role, adminKey } = req.body;

    if (!username || !email || !password || !address || !contact) {
        req.flash('error', 'All fields are required.');
        return res.redirect('/register');
    }

    if (role === 'admin' && adminKey !== 'C237_AdminKey') {
        req.flash('error', 'Invalid Admin Key.');
        req.flash('formData', req.body);
        return res.redirect('/register');
    }

    const sql = `
        INSERT INTO users (username, email, password, address, contact, role) 
        VALUES (?, ?, SHA1(?), ?, ?, ?)
    `;
    db.query(sql, [username, email, password, address, contact, role || 'user'], (err) => {
        if (err) {
            console.error('Registration error:', err);
            req.flash('error', 'Registration failed. Please try again.');
            return res.redirect('/register');
        }
        req.flash('success', 'Registration successful! Please log in.');
        res.redirect('/login');
    });
});

// Login
app.get('/login', (req, res) => {
    res.render('login', { 
        user: req.session.user, 
        errors: req.flash('error'), 
        messages: req.flash('success') 
    });
});

app.post('/login', (req, res) => {
    const { email, password } = req.body;
    const sql = 'SELECT * FROM users WHERE email = ? AND password = SHA1(?)';
    db.query(sql, [email, password], (err, results) => {
        if (err) {
            console.error('Login error:', err);
            req.flash('error', 'Login failed. Please try again.');
            return res.redirect('/login');
        }
        if (results.length > 0) {
            req.session.user = results[0];
            res.redirect('/dashboard');
        } else {
            req.flash('error', 'Invalid email or password.');
            res.redirect('/login');
        }
    });
});

// Dashboard
app.get('/dashboard', checkAuthenticated, (req, res) => {
    const user = req.session.user;

    if (user.role === 'admin') {
        // Fetch recent users for admin dashboard
        db.query(
            'SELECT user_id, username, email, registered_at FROM users ORDER BY registered_at DESC LIMIT 10',
            (err, results) => {
                if (err) {
                    console.error('Error fetching recent users:', err);
                    req.flash('error', 'Could not load recent registrations.');
                    return res.render('admindashboard', { 
                        user, 
                        messages: req.flash('success'), 
                        errors: req.flash('error'), 
                        recentUsers: [] 
                    });
                }

                res.render('admindashboard', { 
                    user, 
                    messages: req.flash('success'), 
                    errors: req.flash('error'), 
                    recentUsers: results 
                });
            }
        );
    } else {
        res.render('dashboard', { 
            user, 
            messages: req.flash('success'), 
            errors: req.flash('error') 
        });
    }
});

// Inventory CRUD
app.get('/products', checkAuthenticated, (req, res) => {
    db.query('SELECT * FROM products', (err, results) => {
        if (err) {
            console.error('Products query error:', err);
            req.flash('error', 'Could not load products.');
            return res.redirect('/dashboard');
        }
        res.render('products', { products: results, user: req.session.user });
    });
});

app.get('/products/new', checkAuthenticated, checkRole('seller'), (req, res) => {
    res.render('newProduct');
});

app.post('/products', checkAuthenticated, checkRole('seller'), (req, res) => {
    const { name, category, price, stock } = req.body;
    const sql = 'INSERT INTO products (name, category, price, stock, seller_id) VALUES (?, ?, ?, ?, ?)';
    db.query(sql, [name, category, price, stock, req.session.user.user_id], (err) => {
        if (err) {
            console.error('Add product error:', err);
            req.flash('error', 'Could not add product.');
            return res.redirect('/products');
        }
        req.flash('success', 'Product added successfully!');
        res.redirect('/products');
    });
});

app.get('/products/edit/:id', checkAuthenticated, checkRole('seller'), (req, res) => {
    db.query('SELECT * FROM products WHERE id = ?', [req.params.id], (err, results) => {
        if (err) {
            console.error('Edit product error:', err);
            req.flash('error', 'Could not load product.');
            return res.redirect('/products');
        }
        res.render('editProduct', { product: results[0] });
    });
});

app.post('/products/update/:id', checkAuthenticated, checkRole('seller'), (req, res) => {
    const { name, category, price, stock } = req.body;
    const sql = 'UPDATE products SET name=?, category=?, price=?, stock=? WHERE id=?';
    db.query(sql, [name, category, price, stock, req.params.id], (err) => {
        if (err) {
            console.error('Update product error:', err);
            req.flash('error', 'Could not update product.');
            return res.redirect('/products');
        }
        req.flash('success', 'Product updated successfully!');
        res.redirect('/products');
    });
});

app.get('/products/delete/:id', checkAuthenticated, checkRole('admin'), (req, res) => {
    db.query('DELETE FROM products WHERE id=?', [req.params.id], (err) => {
        if (err) {
            console.error('Delete product error:', err);
            req.flash('error', 'Could not delete product.');
            return res.redirect('/products');
        }
        req.flash('success', 'Product deleted successfully!');
        res.redirect('/products');
    });
});

// Logout
app.get('/logout', (req, res) => {
    req.session.destroy(() => res.redirect('/'));
});

// Server
app.listen(3000, () => console.log('ResellVault running on port http://localhost:3000/'));
