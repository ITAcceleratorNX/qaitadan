# Qaitadan CRM

Внутренняя CRM: Backend-фундамент + справочники + UI справочников.

## Быстрый старт

```bash
# Backend
cd backend
cp .env.example .env
npm install
npx prisma migrate deploy
npx prisma db seed
npm run start:dev

# Frontend
cd ../frontend
npm install
npm run dev
```

- UI: http://localhost:5173  
- API/Swagger: http://localhost:3000/api/docs  
- Admin: `admin@qaitadan.local` / `Admin123!`

Приёмка Backend по ТЗ: `backend/docs/ACCEPTANCE.md`  
Проверка снимков цен: `cd backend && npm run verify:snapshots`
