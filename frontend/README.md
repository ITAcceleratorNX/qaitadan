# Qaitadan CRM — Frontend

React + Vite. Раздел «Справочники» (услуги, пакеты, сотрудники).

## Запуск

```bash
# Backend должен работать на :3000
cd backend && npm run start:dev

# Frontend
cd frontend
npm install
npm run dev
```

Открыть: http://localhost:5173  
Логин: `admin@qaitadan.local`, пароль — `ADMIN_PASSWORD` из `backend/.env`

Прокси `/api` → `http://localhost:3000` настроен в `vite.config.ts`.
