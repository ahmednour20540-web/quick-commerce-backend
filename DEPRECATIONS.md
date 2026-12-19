# DEPRECATIONS.md

هذا الملف يوثق كل الـ Endpoints / الحقول / السلوكيات المُعلّنة كـ Deprecated.
أي عنصر مُدرج هنا لا يزال يعمل (Backward-Compatible)، لكن سيتم إزالته في إصدار مستقبلي.

---

## Phase 1B - Shopra v1.0

### Endpoints

| Legacy (Deprecated) | Canonical (New) | Module | Removal Date |
|---|---|---|---|
| `GET /catalog/stats` | `GET /admin/catalog/stats` | Catalog | TBD |
| `GET /catalog/products` | `GET /admin/catalog/products` | Catalog | TBD |
| `POST /catalog/products` | `POST /admin/catalog/products` | Catalog | TBD |
| `PUT /catalog/products/:id` | `PUT /admin/catalog/products/:id` | Catalog | TBD |
| `PATCH /catalog/products/:id/status` | `PATCH /admin/catalog/products/:id/status` | Catalog | TBD |
| `PATCH /catalog/products/bulk-status` | `PATCH /admin/catalog/products/bulk-status` | Catalog | TBD |
| `POST /catalog/upload` | `POST /admin/catalog/upload` | Catalog | TBD |
| `POST /catalog/products/process-bulk` | `POST /admin/catalog/products/process-bulk` | Catalog | TBD |
| `POST /catalog/products/:id/process` | `POST /admin/catalog/products/:id/process` | Catalog | TBD |

### ملاحظات

- كل الـ Endpoints القديمة تظل تعمل (Alias) حتى إشعار آخر.
- الحماية (AuthGuard + RolesGuard + ADMIN) مطبقة على الـ Canonical والـ Legacy معاً.
- التطبيقات يجب أن تبدأ بالهجرة إلى الـ Canonical (`/admin/...`).

### كيف نُهاجر؟

1. في تطبيق الأدمن، غيّر الـ Base Path لكل طلبات الكتالوج من `/catalog/...` إلى `/admin/catalog/...`.
2. لا حاجة لتغيير الـ Body أو الـ Response (متطابقان).
3. تأكد من إرسال Firebase Token في الـ Headers (لم يتغير).

---

**آخر تحديث:** 2026-12-19
