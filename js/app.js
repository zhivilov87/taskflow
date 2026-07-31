// ==================== TaskFlow Agent with Firebase ====================

const firebaseConfig = {
    apiKey: "AIzaSyAfcswGaxUxbEKVgOXOJ9MC2X6hnjNjKZI",
    authDomain: "agent-4814e.firebaseapp.com",
    databaseURL: "https://agent-4814e-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "agent-4814e",
    storageBucket: "agent-4814e.firebasestorage.app",
    messagingSenderId: "521619747588",
    appId: "1:521619747588:web:944e591d431f7c0a44d651"
};

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, set, onValue, remove, update } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

let app, db;
let firebaseConnected = false;

try {
    app = initializeApp(firebaseConfig);
    db = getDatabase(app);
    firebaseConnected = true;
    console.log('✅ Firebase ініціалізовано');
} catch (e) {
    console.error('❌ Помилка Firebase:', e);
    firebaseConnected = false;
}

function getDeviceId() {
    let deviceId = localStorage.getItem('taskflow_deviceId');
    if (!deviceId) {
        deviceId = 'device_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
        localStorage.setItem('taskflow_deviceId', deviceId);
    }
    return deviceId;
}

const deviceId = getDeviceId();

class TaskFlowAgent {
    constructor() {
        this.tasks = [];
        this.settings = {
            reminderTime: '09:00',
            notificationsEnabled: true,
            darkMode: false
        };
        this.currentFilter = 'all';
        this.init();
    }

    init() {
        this.loadLocalSettings();
        this.setupEventListeners();
        this.renderDate();
        
        if (firebaseConnected) {
            this.setupFirebaseSync();
        } else {
            this.loadLocalFallback();
            this.showToast('⚠️ Firebase не підключено. Режим офлайн.');
        }
        
        this.checkDayChange();
        this.requestNotificationPermission();
        this.setupDailyReminder();
        
        setInterval(() => this.checkDayChange(), 60000);
    }

    loadLocalSettings() {
        try {
            const saved = localStorage.getItem('taskflow_settings');
            if (saved) {
                this.settings = { ...this.settings, ...JSON.parse(saved) };
            }
            if (this.settings.darkMode) {
                document.documentElement.setAttribute('data-theme', 'dark');
                document.getElementById('darkMode').checked = true;
            }
            document.getElementById('reminderTime').value = this.settings.reminderTime;
            document.getElementById('notificationsEnabled').checked = this.settings.notificationsEnabled;
        } catch (e) {
            console.error('Помилка завантаження налаштувань:', e);
        }
    }

    setupFirebaseSync() {
        console.log('🔄 Налаштування Firebase sync...');
        const tasksRef = ref(db, 'tasks');
        
        onValue(tasksRef, (snapshot) => {
            console.log('📥 Дані отримано з Firebase');
            const data = snapshot.val();
            if (data) {
                this.tasks = Object.entries(data).map(([id, task]) => ({
                    id,
                    ...task
                }));
                console.log(`📊 Завантажено ${this.tasks.length} завдань`);
            } else {
                this.tasks = [];
                console.log('📭 Firebase порожній');
            }
            this.renderTasks();
            this.updateStats();
        }, (error) => {
            console.error('❌ Firebase помилка:', error);
            this.showToast('⚠️ Помилка з\'єднання з Firebase');
            this.loadLocalFallback();
        });
    }

    saveTaskToFirebase(task) {
        if (!firebaseConnected) {
            console.warn('Firebase не підключено, зберігаємо локально');
            this.saveLocalTask(task);
            return Promise.resolve();
        }
        
        const tasksRef = ref(db, 'tasks/' + task.id);
        return set(tasksRef, {
            text: task.text,
            priority: task.priority,
            completed: task.completed,
            date: task.date,
            createdAt: task.createdAt || Date.now(),
            completedAt: task.completedAt || null,
            carriedOver: task.carriedOver || false,
            carryCount: task.carryCount || 0,
            deviceId: deviceId,
            updatedAt: Date.now()
        }).then(() => {
            console.log('✅ Завдання збережено в Firebase');
        }).catch(err => {
            console.error('❌ Помилка збереження в Firebase:', err);
            this.saveLocalTask(task);
            throw err;
        });
    }

    updateTaskInFirebase(id, updates) {
        if (!firebaseConnected) {
            this.updateLocalTask(id, updates);
            return Promise.resolve();
        }
        
        const taskRef = ref(db, 'tasks/' + id);
        return update(taskRef, { ...updates, updatedAt: Date.now() })
            .catch(err => {
                console.error('❌ Помилка оновлення:', err);
                this.updateLocalTask(id, updates);
            });
    }

    deleteTaskFromFirebase(id) {
        if (!firebaseConnected) {
            this.deleteLocalTask(id);
            return Promise.resolve();
        }
        
        const taskRef = ref(db, 'tasks/' + id);
        return remove(taskRef).catch(err => {
            console.error('❌ Помилка видалення:', err);
            this.deleteLocalTask(id);
        });
    }

    saveLocalTask(task) {
        let tasks = JSON.parse(localStorage.getItem('taskflow_tasks') || '[]');
        tasks.unshift(task);
        localStorage.setItem('taskflow_tasks', JSON.stringify(tasks));
        this.tasks = tasks;
        this.renderTasks();
        this.updateStats();
    }

    updateLocalTask(id, updates) {
        let tasks = JSON.parse(localStorage.getItem('taskflow_tasks') || '[]');
        const index = tasks.findIndex(t => t.id === id);
        if (index !== -1) {
            tasks[index] = { ...tasks[index], ...updates };
            localStorage.setItem('taskflow_tasks', JSON.stringify(tasks));
            this.tasks = tasks;
            this.renderTasks();
            this.updateStats();
        }
    }

    deleteLocalTask(id) {
        let tasks = JSON.parse(localStorage.getItem('taskflow_tasks') || '[]');
        tasks = tasks.filter(t => t.id !== id);
        localStorage.setItem('taskflow_tasks', JSON.stringify(tasks));
        this.tasks = tasks;
        this.renderTasks();
        this.updateStats();
    }

    loadLocalFallback() {
        const saved = localStorage.getItem('taskflow_tasks');
        if (saved) {
            this.tasks = JSON.parse(saved);
            this.renderTasks();
            this.updateStats();
            console.log(`📦 Завантажено ${this.tasks.length} локальних завдань`);
        }
    }

    addTask(text, priority = 'medium') {
        if (!text.trim()) {
            this.showToast('⚠️ Введіть текст завдання');
            return;
        }
        
        const task = {
            id: Date.now().toString(36) + Math.random().toString(36).substr(2),
            text: text.trim(),
            priority,
            completed: false,
            date: new Date().toDateString(),
            createdAt: Date.now(),
            carriedOver: false,
            carryCount: 0
        };
        
        this.saveTaskToFirebase(task)
            .then(() => {
                this.showToast('✅ Завдання додано');
                if (priority === 'high') {
                    setTimeout(() => {
                        this.sendNotification('🔴 Важливе завдання!', `"${text}" — додано з високим пріоритетом`);
                    }, 1000);
                }
            })
            .catch(err => {
                console.error('Помилка:', err);
                this.showToast('❌ Помилка збереження');
            });
    }

    toggleTask(id) {
        const task = this.tasks.find(t => t.id === id);
        if (task) {
            const newCompleted = !task.completed;
            this.updateTaskInFirebase(id, {
                completed: newCompleted,
                completedAt: newCompleted ? Date.now() : null
            }).then(() => {
                if (newCompleted) {
                    this.showToast('🎉 Завдання виконано!');
                    this.triggerConfetti();
                }
            });
        }
    }

    deleteTask(id) {
        if (confirm('Видалити це завдання?')) {
            this.deleteTaskFromFirebase(id)
                .then(() => this.showToast('🗑️ Завдання видалено'))
                .catch(err => {
                    console.error('Помилка видалення:', err);
                    this.showToast('❌ Помилка видалення');
                });
        }
    }

    editTask(id) {
        const task = this.tasks.find(t => t.id === id);
        if (!task) return;
        
        const newText = prompt('Редагувати завдання:', task.text);
        if (newText !== null && newText.trim()) {
            this.updateTaskInFirebase(id, { text: newText.trim() })
                .then(() => this.showToast('✏️ Завдання оновлено'));
        }
    }

    carryOverTasks(lastDate) {
        const pendingTasks = this.tasks.filter(t => !t.completed && t.date === lastDate);
        
        if (pendingTasks.length > 0) {
            const today = new Date().toDateString();
            
            pendingTasks.forEach(task => {
                this.updateTaskInFirebase(task.id, {
                    date: today,
                    carriedOver: true,
                    carryCount: (task.carryCount || 0) + 1,
                    priority: (task.carryCount || 0) >= 2 ? 'high' : task.priority
                });
            });
            
            this.showToast(`📋 Перенесено ${pendingTasks.length} невиконаних завдань`);
            this.sendNotification('⏰ Невиконані завдання', `${pendingTasks.length} завдань перенесено на сьогодні!`);
        }
        
        const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        this.tasks.forEach(task => {
            if (task.completed && task.completedAt && task.completedAt < weekAgo) {
                this.deleteTaskFromFirebase(task.id);
            }
        });
    }

    checkDayChange() {
        const lastCheck = localStorage.getItem('taskflow_lastCheck');
        const now = new Date().toDateString();
        
        if (lastCheck !== now) {
            localStorage.setItem('taskflow_lastCheck', now);
            this.carryOverTasks(lastCheck);
            this.renderDate();
        }
    }

    getFilteredTasks() {
        const today = new Date().toDateString();
        
        switch (this.currentFilter) {
            case 'pending':
                return this.tasks.filter(t => !t.completed && t.date === today);
            case 'completed':
                return this.tasks.filter(t => t.completed);
            case 'overdue':
                return this.tasks.filter(t => !t.completed && t.date !== today);
            case 'all':
            default:
                return this.tasks.filter(t => t.date === today || !t.completed);
        }
    }

    renderTasks() {
        const container = document.getElementById('tasksContainer');
        const filtered = this.getFilteredTasks();
        
        if (filtered.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">📋</div>
                    <p>${this.getEmptyMessage()}</p>
                </div>
            `;
            return;
        }
        
        filtered.sort((a, b) => {
            if (a.completed !== b.completed) return a.completed ? 1 : -1;
            const priorityOrder = { high: 0, medium: 1, low: 2 };
            return priorityOrder[a.priority] - priorityOrder[b.priority];
        });
        
        container.innerHTML = filtered.map(task => this.createTaskHTML(task)).join('');
    }

    createTaskHTML(task) {
        const today = new Date().toDateString();
        const isOverdue = !task.completed && task.date !== today;
        const priorityClass = `${task.priority}-priority`;
        
        return `
            <div class="task-card ${task.completed ? 'completed' : ''} ${isOverdue ? 'overdue' : ''} ${priorityClass}" data-id="${task.id}">
                <div class="task-checkbox ${task.completed ? 'checked' : ''}" onclick="agent.toggleTask('${task.id}')"></div>
                <div class="task-content">
                    <div class="task-text">${this.escapeHtml(task.text)}</div>
                    <div class="task-meta">
                        <span class="priority-badge priority-${task.priority}">
                            ${this.getPriorityLabel(task.priority)}
                        </span>
                        ${task.carriedOver ? '<span>🔄 Перенесено</span>' : ''}
                        ${isOverdue ? `<span>📅 ${task.date}</span>` : ''}
                        ${task.carryCount > 0 ? `<span>📊 ${task.carryCount}x</span>` : ''}
                    </div>
                </div>
                <div class="task-actions">
                    <button class="task-btn" onclick="agent.editTask('${task.id}')" title="Редагувати">✏️</button>
                    <button class="task-btn delete" onclick="agent.deleteTask('${task.id}')" title="Видалити">🗑️</button>
                </div>
            </div>
        `;
    }

    updateStats() {
        const today = new Date().toDateString();
        const todayTasks = this.tasks.filter(t => t.date === today);
        
        document.getElementById('totalTasks').textContent = todayTasks.length;
        document.getElementById('completedTasks').textContent = todayTasks.filter(t => t.completed).length;
        document.getElementById('pendingTasks').textContent = todayTasks.filter(t => !t.completed).length;
    }

    renderDate() {
        const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
        document.getElementById('currentDate').textContent = new Date().toLocaleDateString('uk-UA', options);
    }

    setupDailyReminder() {
        const checkReminder = () => {
            const now = new Date();
            const [hours, minutes] = this.settings.reminderTime.split(':');
            if (now.getHours() === parseInt(hours) && now.getMinutes() === parseInt(minutes)) {
                this.sendDailyReminder();
            }
        };
        setInterval(checkReminder, 60000);
        checkReminder();
    }

    sendDailyReminder() {
        const today = new Date().toDateString();
        const pendingCount = this.tasks.filter(t => !t.completed && t.date === today).length;
        if (pendingCount > 0) {
            this.sendNotification('⏰ TaskFlow Нагадування', `У вас ${pendingCount} невиконаних завдань на сьогодні!`);
        }
    }

    async requestNotificationPermission() {
        if ('Notification' in window && Notification.permission === 'default') {
            const permission = await Notification.requestPermission();
            if (permission === 'granted') this.showToast('🔔 Сповіщення увімкнено');
        }
    }

    sendNotification(title, body) {
        if (!this.settings.notificationsEnabled) return;
        if ('Notification' in window && Notification.permission === 'granted') {
            new Notification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-72.png', tag: 'taskflow', requireInteraction: true });
        }
        this.showNotification(title, body);
    }

    showNotification(title, body) {
        const panel = document.getElementById('notificationPanel');
        const list = document.getElementById('notificationList');
        const item = document.createElement('div');
        item.className = 'notification-item';
        item.innerHTML = `<strong>${title}</strong><br>${body}`;
        list.prepend(item);
        panel.classList.add('visible');
        setTimeout(() => {
            item.remove();
            if (list.children.length === 0) panel.classList.remove('visible');
        }, 10000);
    }

    showToast(message) {
        const existing = document.querySelector('.toast');
        if (existing) existing.remove();
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }

    triggerConfetti() {
        const colors = ['#6366f1', '#8b5cf6', '#22c55e', '#f59e0b', '#ef4444'];
        for (let i = 0; i < 30; i++) {
            const confetti = document.createElement('div');
            confetti.style.cssText = `position:fixed;width:10px;height:10px;background:${colors[Math.floor(Math.random()*colors.length)]};left:50%;top:50%;border-radius:50%;pointer-events:none;z-index:9999;`;
            document.body.appendChild(confetti);
            const angle = (Math.PI * 2 * i) / 30;
            const velocity = 100 + Math.random() * 100;
            let x = 0, y = 0, opacity = 1;
            const animate = () => {
                x += Math.cos(angle) * velocity * 0.02;
                y += Math.sin(angle) * velocity * 0.02 + 2;
                opacity -= 0.02;
                confetti.style.transform = `translate(${x}px,${y}px)`;
                confetti.style.opacity = opacity;
                if (opacity > 0) requestAnimationFrame(animate);
                else confetti.remove();
            };
            requestAnimationFrame(animate);
        }
    }

    updateSettings(newSettings) {
        this.settings = { ...this.settings, ...newSettings };
        localStorage.setItem('taskflow_settings', JSON.stringify(this.settings));
    }

    clearAll() {
        const promises = this.tasks.map(t => this.deleteTaskFromFirebase(t.id));
        Promise.all(promises).then(() => this.showToast('🗑️ Всі дані очищено'));
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    getPriorityLabel(priority) {
        const labels = { high: '🔴 Високий', medium: '🟡 Середній', low: '🟢 Низький' };
        return labels[priority] || priority;
    }

    getEmptyMessage() {
        const messages = { all: 'Немає завдань. Додайте перше! 🎯', pending: 'Всі завдання виконано! 🎉', completed: 'Поки що нічого не виконано', overdue: 'Немає прострочених завдань' };
        return messages[this.currentFilter] || messages.all;
    }

    setupEventListeners() {
        document.getElementById('taskInput').addEventListener('keypress', (e) => { if (e.key === 'Enter') addTask(); });
        document.getElementById('reminderTime').addEventListener('change', (e) => this.updateSettings({ reminderTime: e.target.value }));
        document.getElementById('notificationsEnabled').addEventListener('change', (e) => this.updateSettings({ notificationsEnabled: e.target.checked }));
    }
}

// ==================== Global Functions ====================

const agent = new TaskFlowAgent();
window.agent = agent;

// ГЛОБАЛЬНІ ФУНКЦІЇ ДЛЯ HTML
window.addTask = function() {
    const input = document.getElementById('taskInput');
    const priority = document.getElementById('prioritySelect').value;
    agent.addTask(input.value, priority);
    input.value = '';
    input.focus();
};

window.setFilter = function(filter) {
    agent.currentFilter = filter;
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.filter === filter);
    });
    agent.renderTasks();
};

window.toggleSettings = function() {
    document.getElementById('settingsModal').classList.toggle('active');
};

window.toggleDarkMode = function() {
    const isDark = document.getElementById('darkMode').checked;
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    agent.updateSettings({ darkMode: isDark });
};

window.clearAllData = function() {
    if (confirm('⚠️ Ви впевнені? Це видалить ВСІ завдання назавжди!')) {
        agent.clearAll();
        toggleSettings();
    }
};

window.focusInput = function() {
    document.getElementById('taskInput').focus();
};

// Service Worker
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(reg => console.log('SW зареєстровано:', reg.scope))
            .catch(err => console.log('SW помилка:', err));
    });
}