# TECH_DEBT.md

قائمة الديون التقنية (Tech Debt) المؤجلة لـ Phase 2 أو ما بعدها.

---

## Phase 2 - Order Module

### 1. `estimatedDeliveryAt` — Dynamic ETA from Distance
- **الحالة الحالية:** `estimatedDeliveryAt = now + prepTime + 20min` (ثابت).
- **المطلوب:** الحساب من `ST_Distance(storeLocation, customerLocation)` + وقت التحضير + وقت التوصيل (حسب المنطقة).
- **السبب:** يتطلب ربط `Zone.deliveryPrice` + `merchant.deliveryRadiusKm` + حساب زمني حقيقي.
- **الأولوية:** متوسطة (ETA الحالي مقبول للـ MVP).

### 2. Captain "No Double Accept" — Full Semantics
- **الحالة الحالية:** يمنع قبول طلب جديد لو عنده (ASSIGNED / PICKED_UP / ON_THE_WAY).
- **المؤجل:** اعتبار `BUSY` status (بعد 3 طلبات متتالية مثلاً) + rate limiting.
- **الأولوية:** منخفضة (الـ check الحالي كافي للـ MVP).

### 3. Captain Available Orders — Smart Filtering
- **الحالة الحالية:** FIFO + ST_Distance if lat/lng provided.
- **المؤجل:** تصفية حسب `deliveryRadiusKm` + `Zone` + ساعات العمل.
- **الأولوية:** متوسطة.

---

## Captains Module

### 4. Redis for Live Location
- **الحالة الحالية:** آخر موقع مخزن في DB (Captain.currentLat/Lng).
- **المطلوب:** Redis hash (captain:{id}:location) + TTL 60s + Geo queries.
- **السبب:** DB write على كل تحديث 30 ثانية = ضغط.
- **الأولوية:** عالية (لما يزيد عدد الكباتن > 50).

### 5. Wallet Transactions (Audit Log)
- **الحالة الحالية:** الحقول `cashInHand` + `totalEarnings` تتحدث على Captain مباشرة.
- **المطلوب:** كل تعديل يُسجَّل في `Transaction` (type=ORDER_EARNING / SETTLEMENT / CASH_COLLECTED).
- **الأولوية:** عالية (للـ Finance module - Phase 2).

### 6. Settlement API
- **الحالة الحالية:** لا يوجد Endpoint للتصفية المالية.
- **المطلوب:** `POST /admin/captains/:id/settle` → يصفر `cashInHand` + يسجل في `Settlement` + `Transaction`.
- **الأولوية:** عالية (Finance module - Phase 2).

---

## Admin / Finance Module

### 7. Commissions & Payouts
- **المطلوب:** Endpoints لإدارة `commissionRate` لكل متجر + `Payout` للمتاجر.
- **الحالة:** Schema جاهز (Merchant.commissionRate + CategoryCommission + Payout).
- **الأولوية:** عالية (Phase 2 - Finance).

### 8. Reports
- **المطلوب:** overview + top merchants + top captains.
- **الأولوية:** متوسطة.

---

## Tech Hygiene

### 9. 3 Controllers in One File
- **الملفات:** `store-products.controller.ts` (3 controllers), `orders.controller.ts` (4 controllers).
- **المطلوب:** فصل كل Controller في ملف مستقل + index.ts للتجميع.
- **الأولوية:** منخفضة (يعمل حالياً بدون مشاكل).

### 10. Pagination
- **الحالة الحالية:** `admin/orders`, `captain/available` فيها page/limit. الباقي لا.
- **المطلوب:** توحيد Pagination لـ `admin/stores`, `admin/captains`, `admin/store-products`.
- **الأولوية:** متوسطة.

---

## DEPRECATIONS Reference

راجع `DEPRECATIONS.md` للـ Endpoints deprecated (مثل `/catalog/*` → `/admin/catalog/*`).

---

**آخر تحديث:** 2026-12-22
