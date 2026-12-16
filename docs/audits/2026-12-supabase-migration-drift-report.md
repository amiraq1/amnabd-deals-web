# تقرير تدقيق انحراف مخطط Supabase وخطة المواءمة (Supabase Migration Drift Audit)

- **المستودع:** `amiraq1/amnabd-deals-web`
- **المشروع المستهدف (Supabase Production):** `nabd` (Project Ref: `gqjlseixaxjetxdyrrrv`)
- **تاريخ التحديث:** 2026-12-16
- **نطاق المهمة:** تدقيق وتوثيق وتحليل مخاطر فقط — **لم تُنفَّذ Phase 5، ولم تُنفَّذ أي عمليات كتابة أو `supabase db push` أو `supabase migration repair` أو `supabase db reset` على الإنتاج.**

---

## 1. Executive Summary

- أظهرت نتائج جرد Phase 4 المبلَّغة وجود **انحراف جوهري (`Drift`)** بين ملفات الهجرة العشر في `supabase/migrations/` وبين سجل `supabase_migrations.schema_migrations` والبنية الفعلية في الإنتاج.
- يحتوي سجل الإنتاج على **4 إصدارات فقط** (`20261024145234`، `20261101092236`، `20261101092345`، `20261105220423`) لا يطابق أي منها أسماء ملفات المستودع (**Unmapped migration history entries**).
- طبقة **Claims/Evidence** (`#8` و`#10`) غير موجودة في الإنتاج (`NOT APPLIED — VERIFIED` وفق نتائج التحقق من الإنتاج المبلَّغة من المالك بتاريخ `2026-12-16`).
- جدول `site_config` في الإنتاج يختلف هيكلياً عن تعريف المستودع (`20261017074946`).
- دالة `public.deal_reports_throttle()` في الإنتاج مبلَّغ عنها بأنها `SECURITY DEFINER` مع `search_path = public, pg_temp` ومنح `EXECUTE` لـ `service_role` ودون فرض `created_at` خادمياً أو القفل العام — وهي **أولوية تحقيق أمني عالية في Phase 5A**، دون الجزم بقابلية الاستغلال قبل قراءة جسم الدالة وصلاحيات `public`.
- **قرار المالك الملزم (`NO MIGRATION REPAIR AUTHORIZED AT PRESENT`):** لا يُصرَّح بتنفيذ `supabase migration repair` لأي من الهجرات العشر حالياً (بما فيها `20261017171000_add_icon_url_to_deals.sql` رغم ثبوت وجود أثرها في الإنتاج وفق استعلام المالك المباشر بتاريخ `2026-12-16`). لا يُخلط بين الحالة التقنية للأثر وبين الإذن الإداري بتعديل `schema_migrations`.

---

## 2. Scope and Evidence Sources

### معجم حالات الأدلة المستخدم في هذا التقرير
- **`VERIFIED`:** نتيجة مدعومة بدليل مباشر تم التحقق منه في ملفات المستودع أو مخرجات Git/CI الحالية.
- **`REPORTED`:** نتيجة أبلغ عنها منفذ تدقيق Phase 4 أو المالك ولم يُعد التحقق منها باستعلام مباشر على الإنتاج من مساحة العمل هذه.
- **`UNKNOWN`:** لا توجد أدلة كافية للحسم.
- **`NOT APPLIED`:** ثبت عدم وجود أثر الهجرة في الإنتاج (وفق الأدلة المبلَّغة).
- **`PARTIALLY APPLIED`:** بعض آثار الهجرة موجودة، لكن التطابق الكامل غير مثبت.
- **`HISTORY DRIFT`:** الأثر موجود (كلياً أو جزئياً)، لكن سجل `schema_migrations` لا يطابق اسم/نسخة الهجرة المتوقعة.

### مصادر الأدلة
1. **فحص المستودع وGitHub مباشرة (`VERIFIED`):** قراءة ملفات `supabase/migrations/*.sql` العشر، `src/lib/loadResources.ts`، `.github/workflows/deploy.yml`، وحالة PRs `#111` و`#112` و`#113`.
2. **نتائج تدقيق Phase 4 ومسح الإنتاج المباشر المقدَّمة من المالك (`2026-12-16`):**
   - ملخص جرد Phase 4 لمشروع `nabd` (`gqjlseixaxjetxdyrrrv`) يُصنَّف **`REPORTED`**.
   - **نتائج استعلام الإنتاج المباشر للهجرة #3 (`OWNER-PROVIDED DIRECT PRODUCTION QUERY RESULTS — 2026-12-16`):** أكّد المالك عبر فحص الإنتاج المباشر بتاريخ `2026-12-16` وجود عمود `deals.icon_url` وتطابق نوعه وقيمه مع الأثر المتوقع من الهجرة، مع بقاء تسجيلها في `schema_migrations` غير محسوم.
   - *ملاحظة توثيقية:* الملف المرجعي `docs/audits/2026-12-supabase-migration-drift-reconciliation.md` **غير متاح محلياً** في مساحة العمل الحالية (`d:\amnabd-deals-web-1`)؛ لذلك لم يُخترع محتواه، واستُخدمت النتائج المبلَّغة من المالك صراحةً دون ادعاء إعادة تنفيذ الاستعلامات من قِبل الوكيل.
3. **الفحص التشغيلي السابق (`docs/audits/2026-11-15-operational-check.md`، 2026-11-15):** مرجع تاريخي مكمّل لجدول `deal_reports` وسجل `deal_reports_created_at_hardening`.

---

## 3. Production Environment Identification

- **Supabase Project:** `nabd`
- **Project Reference:** `gqjlseixaxjetxdyrrrv`
- **وضع الوصول في هذه المهمة:** لا توجد بيانات اعتماد أو أدوات اتصال مباشرة بالإنتاج في مساحة العمل؛ لم تُنفَّذ أي استعلامات أو تعديلات على الإنتاج.

---

## 4. Repository and PR State

| المسار / PR | الفرع | `HEAD` SHA (مختصر) | الحالة | الملاحظات والاتساق |
|---|---|---|---|---|
| [PR #111](https://github.com/amiraq1/amnabd-deals-web/pull/111) | `agent/phase2-security-remediation` | `0084fde` | `OPEN` (`MERGEABLE` / `BLOCKED` بانتظار المراجعة) | يصلح رمز `***` في `20261119190000...` داخل الفرع، ويحدّث `package-lock.json`، ويضيف `test:migrations` و`validate-migrations` (على `postgres:16-alpine` معزول في CI). **ملف `20261119190000...` على `main` ما زال يحتوي `***` طالما لم يُدمج PR #111.** ولا يثبت PR #111 حالة الإنتاج. |
| [PR #112](https://github.com/amiraq1/amnabd-deals-web/pull/112) | `docs/claims-evidence-production-status` | `8a0478b` | `OPEN` (`MERGEABLE` / `BLOCKED` بانتظار المراجعة) | يوثّق في `docs/claims-evidence-status.md` أن Claims/Evidence غير مفعّلة في الإنتاج ولا تستخدمها الواجهة؛ لا يعني تطبيق أي هجرة أو تفعيل الميزة. |
| [PR #113](https://github.com/amiraq1/amnabd-deals-web/pull/113) | `docs/supabase-migration-drift-report` | (هذا التحديث) | `OPEN` | يوثّق انحراف المخطط وسجل الهجرات وخطة المواءمة غير المنفَّذة. |
| `main` | `main` | `3dff620` | محمي | لم يُعدَّل مباشرةً. |
| `agent/simplify-deal-ui` | فرع محلي مستقل | `444997f` | محلي | عمل UI مستقل لم يُمسّ ولم يختلط بأي PR. |

---

## 5. Migration Drift Matrix (10 Migrations)

| # | Migration (الاسم الكامل) | الغرض من الهجرة (`VERIFIED` من SQL) | الأدلة المتوفرة | الحالة | درجة الثقة | ما لا يزال غير معروف | الإجراء التالي الآمن | تفويض المالك (`Owner Authorization`) |
|---|---|---|---|---|---|---|---|---|
| 1 | `20261017074923_create_amnabd_deals_tables.sql` | ملف تعليقات SQL فقط بلا أوامر تنفيذية (`NO-OP`). | فحص الملف (`VERIFIED`: تعليقات فقط) + تقرير Phase 4 (`REPORTED`: NO-OP مؤكد). | `PARTIALLY APPLIED` / `NO-OP` (`REPORTED`) | متوسطة–عالية | هل يقابلها أي إدخال في `schema_migrations` أو لا. | التحقق من `statements` في `schema_migrations` وإبقاء الملف كما هو. | **`REPAIR PROHIBITED BY OWNER`** — لا يُصرَّح بأي `migration repair`؛ ملف بلا أوامر تنفيذية. |
| 2 | `20261017074946_create_amnabd_deals_tables.sql` | إنشاء `deals` و`usage_guides` و`site_config` (`id text DEFAULT 'main'`, `overview`, `section_labels`, `last_reviewed`) + RLS + سياسات `public_select_*`. | فحص الملف (`VERIFIED`) + Phase 4 (`REPORTED`: `deals` و`usage_guides` متطابقان، لكن `site_config` مختلف جذرياً: `id integer = 1`, `updated_at`, بلا `overview`). | `PARTIALLY APPLIED` | عالية للأثر العام / متوسطة للتفاصيل (`REPORTED`) | الفهارس والقيود التفصيلية على `deals`/`usage_guides` وقراءة `statements` في `schema_migrations`. | جرد قرائي كامل لـ `site_config` و`deals` و`usage_guides`؛ عدم إعادة تشغيل الملف. | **`REPAIR PROHIBITED BY OWNER`** — ممنوع، و`site_config` لا يطابق تعريف الهجرة. |
| 3 | `20261017171000_add_icon_url_to_deals.sql` | إضافة `icon_url text` إلى `deals` وتنفيذ **10 جمل `UPDATE deals SET icon_url = ...`** لعشرة عروض. | فحص الملف (`VERIFIED`) + **`OWNER-PROVIDED DIRECT PRODUCTION QUERY RESULTS — 2026-12-16`**: وجود `deals.icon_url` وتطابق نوعه وقيمه، دون حسم مطابقته لأحد الإدخالات الـ 4 في `schema_migrations`. | **Database Effect:** `EFFECT PRESENT — OWNER-REPORTED VERIFIED`<br>**Migration History Mapping:** `UNKNOWN — UNMAPPED`<br>**Administrative Authorization:** `REPAIR PROHIBITED BY OWNER` | عالية للأثر وفق تقرير المالك (`2026-12-16`) / غير محسومة للسجل | ربط الهجرة بإحدى النسخ الـ 4 في `schema_migrations` عبر قراءة `statements`. | استخراج `statements` في Phase 5D لتوثيق التاريخ الفعلي دون افتراض أو تعديل السجل. | **`REPAIR PROHIBITED BY OWNER`** — لا يوجد تفويض من المالك؛ وجود الأثر التقني لا يبيح تعديل `schema_migrations`. |
| 4 | `20261020150000_phase0_deals_schema_and_classification.sql` | إضافة 6 أعمدة (`name`, `headline_value`, `key_condition`, `use_cases`, `status DEFAULT 'verifying'`, `ends_at`) + `UPDATE deals` لـ 27 عرضاً. | فحص الملف (`VERIFIED`) + Phase 4 (`REPORTED`: الأعمدة الـ 6 و27 قيمة `name`/`status` موجودة، لكن `status` يفتقد `DEFAULT 'verifying'`). | `HISTORY DRIFT` + `PARTIALLY APPLIED` | عالية (`REPORTED`) | بقية القيود/القيم الافتراضية (`use_cases` default) وسبب غياب default على `status`. | عدم إعادة تشغيل الملف (يحوي `UPDATE deals`)؛ إعداد هجرة تصحيحية لاحقاً عبر Staging لضبط الـ default إن لزم. | **`REPAIR PROHIBITED BY OWNER`** — وأثر `DEFAULT 'verifying'` غير مطابق بالكامل. |
| 5 | `20261020210000_deal_reports.sql` | إنشاء `public.deal_reports` (`note <= 280`، `reason` enum) + فهرس + RLS + سياسة إدخال مقيدة بالتحقق من `deal_slug` و`reason` و`note`. | فحص الملف (`VERIFIED`) + Phase 4 (`REPORTED`: `note <= 500`، بلا `reason` enum، وسياسة إدخال `WITH CHECK (true)`). | `PARTIALLY APPLIED` | عالية (`REPORTED`) | وجود فهرس `idx_deal_reports_slug_created` وتفاصيل `char_length(deal_slug)`. | جرد قيود وفهارس وسياسات `deal_reports` تمهيداً لـ Phase 5C. | **`REPAIR PROHIBITED BY OWNER`** — والقيود والسياسة في الإنتاج أضعف من الملف. |
| 6 | `20261023000001_deal_reports_slug_fk.sql` | يعرّف الملف في المستودع قيد **`deals_slug_unique`** (`UNIQUE` على `deals.slug` إن لم يوجد قيد فريد أحادي العمود مسبقاً) وقيد **`deal_reports_slug_fk`** (`FOREIGN KEY` على `deal_reports.deal_slug` → `deals.slug`). | فحص الملف (`VERIFIED`) + Phase 4 (`REPORTED`: لا يوجد FK على `deal_reports` في الإنتاج). | `NOT APPLIED` | عالية (`REPORTED`) | هل يوجد قيد فريد على `deals.slug` في الإنتاج وما اسمه الفعلي في `pg_constraint`، وهل توجد صفوف يتيمة في `deal_reports`؟ | فحص الصفوف اليتيمة وقراءة `pg_constraint` في Phase 5C قبل اقتراح أي تصحيح. | **`REPAIR PROHIBITED BY OWNER`** — والأثر غير موجود في الإنتاج. |
| 7 | `20261026120000_deal_reports_hardening.sql` | إنشاء `idx_deal_reports_created_at` + دالة `deal_reports_throttle()` (`search_path = pg_catalog`، `note <= 280`، قفل لكل slug) + سحب `EXECUTE` + ربط الزناد. | فحص الملف (`VERIFIED`) + Phase 4 (`REPORTED`: صلاحيات الأعمدة موجودة، لكن الدالة نسخة أقدم بـ `search_path = public, pg_temp` و`EXECUTE` لـ `service_role`). | `UNKNOWN` / `PARTIALLY APPLIED` | منخفضة–متوسطة (`REPORTED`) | نص `deal_reports_throttle()` الفعلي في الإنتاج، وجود `idx_deal_reports_created_at`، وعلاقته بالإدخالات الـ 4 في `schema_migrations`. | قراءة تعريف الدالة و`pg_indexes` في Phase 5A. | **`REPAIR PROHIBITED BY OWNER`** — والأثر الفعلي لا يطابق النسخة المشددة. |
| 8 | `20261026130000_deal_claims_and_evidence.sql` | إنشاء `deal_claims`, `deal_claim_evidence`, `publishable_claims`, `touch_updated_at()`, `claim_evidence_status(uuid)`, `claim_is_publishable(uuid)` + RLS. | فحص الملف (`VERIFIED`) + Phase 4 (`REPORTED`: الجداول والعرض والدوال غير موجودة بالكامل). | `NOT APPLIED — VERIFIED` | عالية (`REPORTED`) | لا شيء يخص وجودها (تأكيد الغياب متسق مع عدم استخدام الواجهة لها). | استبعادها من مسار النشر الحالي واشتراط Staging قبل أي تفعيل. | **`REPAIR PROHIBITED BY OWNER`** — والميزة غير مطبقة وغير مفعّلة. |
| 9 | `20261103120000_deal_reports_created_at_hardening.sql` | تحديث `deal_reports_throttle()` (فرض `new.created_at := pg_catalog.now()`، قفل عام `74839201`، `search_path = pg_catalog`) + `REVOKE/GRANT` للأعمدة. | فحص الملف (`VERIFIED`) + Phase 4 (`REPORTED`: صلاحيات الأعمدة موجودة، لكن الدالة بلا فرض `created_at` وبلا قفل عام وبـ `search_path = public, pg_temp`). | `HISTORY DRIFT` / `PARTIALLY APPLIED` | متوسطة (`REPORTED`) | هوية SQL الفعلي في الإدخالات الـ 4 من `schema_migrations` وتعريف الدالة الكامل في الإنتاج. | تنفيذ استعلامات القراءة في Phase 5A ومعالجة الدالة في Phase 5B عبر Staging. | **`REPAIR PROHIBITED BY OWNER`** — والدالة تفتقر لأهم ضوابط هذه الهجرة. |
| 10 | `20261119190000_harden_deal_claim_function_search_path.sql` | `ALTER FUNCTION` لضبط `search_path = pg_catalog` على دالتَي Claims/Evidence. | فحص الملف (`VERIFIED`: على `main` ما زال ينتهي بـ `***`؛ PR #111 يزيلها) + Phase 4 (`REPORTED`: الدالتان غير موجودتين في الإنتاج). | `NOT APPLIED — VERIFIED` | عالية (`REPORTED`) | لا ينطبق على الإنتاج حالياً لغياب الدالتين. | عدم تشغيلها منفردة؛ تُحفظ ضمن مسار Claims/Evidence المؤجل. | **`REPAIR PROHIBITED BY OWNER`** — والدالتان غير موجودتين. |

---

## 6. `schema_migrations` Unmapped Entries

وفق نتائج Phase 4 المبلَّغة (`REPORTED`)، يحتوي جدول `supabase_migrations.schema_migrations` في الإنتاج على **4 إصدارات فقط**، لا يطابق أي منها أسماء ملفات `supabase/migrations/*.sql`:

1. `20261024145234`
2. `20261101092236`
3. `20261101092345`
4. `20261105220423`

- **توصيف الحالة:** **Unmapped migration history entries**.
- **القيود التفسيرية:**
  - أسماء/أرقام الإصدارات وحدها لا تكفي لتحديد محتوى SQL الذي نُفّذ تحت كل إصدار.
  - عمود `statements` (أو أي سجل أصلي موثوق) لم يُستخرج وفق نتائج التدقيق المبلَّغة.
  - ربط أي نسخة من هذه النسخ الأربع بأي ملف من الملفات العشرة في المستودع سيكون **تخميناً غير مقبول هندسياً**.
  - **المطلوب:** استخراج `version`, `name`, `statements` من `supabase_migrations.schema_migrations` بصلاحية قراءة فقط لتوثيق التاريخ الفعلي للتنفيذ (دون أن يعني ذلك الإذن بأي `migration repair`).

---

## 7. `site_config` Drift

1. **مقارنة المخططين:**
   - **المستودع (`20261017074946_create_amnabd_deals_tables.sql:87-92` — `VERIFIED`):** `id text PRIMARY KEY DEFAULT 'main'`، `overview jsonb NOT NULL DEFAULT '{}'::jsonb`، `section_labels jsonb NOT NULL DEFAULT '{}'::jsonb`، `last_reviewed date`. كما أن الواجهة (`src/lib/loadResources.ts:145-147`) تستعلم `.eq('id', 'main')`.
   - **الإنتاج (`REPORTED` في Phase 4):** `id` من نوع `integer` (سجل واحد `id = 1`)، `updated_at`، ولا يوجد عمود `overview`.
2. **لماذا يُمنع إعادة تشغيل الهجرة التاريخية:** `CREATE TABLE IF NOT EXISTS site_config` لن يغيّر جدولاً قائماً، بينما افتراض تطابق `20261017074946` وتسجيلها كـ `applied` يغطي على اختلاف فعلي في نوع `id` والأعمدة.
3. **المعلومات الناقصة:** قائمة الأعمدة الكاملة، أنواعها، القيود، سياسات RLS، وما يعيده استعلام `site_config` حالياً للموقع الحي.
4. **الضوابط:** لا إعادة إنشاء للجدول، ولا إسقاط أعمدة، ولا إعادة كتابة بيانات الإنتاج؛ أي هجرة تصحيحية تُدرس لاحقاً فقط بعد مراجعة توافق التطبيق والبيانات.

---

## 8. `deal_reports` Schema and RLS Drift

تقييم مقسَّم إلى 6 محاور استناداً إلى الملفات (`VERIFIED`) ونتائج Phase 4 (`REPORTED`):

1. **Schema constraints:** في الإنتاج (`REPORTED`) يسمح `note` حتى `500` حرف بدلاً من `280` (`20261020210000:8`)، ولا يوجد قيد `CHECK`/enum على `reason` خلافاً للمستودع (`'expired', 'card_changed', 'terms_changed', 'broken_link'`).
2. **RLS policies:** سياسة `INSERT` في الإنتاج تحتوي `WITH CHECK (true)` (`REPORTED`) بدلاً من شروط `char_length(deal_slug)` و`reason` و`note` في `20261020210000:26-29`. *وجود RLS مفعّل لا يعني أن السياسة آمنة أو تتحقق من المدخلات.*
3. **Foreign keys:** لا يوجد Foreign Key على `deal_slug` في الإنتاج (`REPORTED`). في ملف المستودع `20261023000001_deal_reports_slug_fk.sql` (`VERIFIED`) تُعرَّف أسماء القيود كالتالي: `deals_slug_unique` (`UNIQUE` على `deals.slug` إن لم يوجد قيد فريد أحادي العمود مسبقاً) و`deal_reports_slug_fk` (`FOREIGN KEY` على `deal_reports.deal_slug`). *هذه الأسماء تخص ملف SQL في المستودع؛ أما الاسم الفعلي لأي قيد قائم في الإنتاج فيجب استخراجه من `pg_constraint` لا افتراضه من ملف الهجرة. وغياب FK لا يثبت وجود استغلال أمني بحد ذاته، لكنه يعني غياب التكامل المرجعي وإمكانية إدخال بلاغات لـ `deal_slug` غير موجود في `deals`.*
4. **Column privileges:** صلاحيات الأعمدة (`deal_slug`, `reason`, `note`) مبلَّغ عن وجودها (`REPORTED`).
5. **Trigger behavior:** الزناد يعتمد على نسخة أقدم من `deal_reports_throttle()` لا تفرض `created_at` خادمياً ولا تطبّق القفل العام (`REPORTED`).
6. **Function privileges:** `EXECUTE` على `deal_reports_throttle()` ممنوح لـ `service_role` (`REPORTED`)، خلافاً لـ `REVOKE ALL ... FROM service_role` في `20261026120000:91` و`20261103120000:69`.

- **الأدلة الناقصة قبل أي هجرة تصحيحية:** `pg_constraint` الكامل، `pg_indexes`، نص سياسات `pg_policies`، `information_schema.column_privileges`، ووجود صفوف يتيمة في `deal_reports`.

---

## 9. `deal_reports_throttle` Security Assessment (أولوية تحقيق عالية)

- **النتيجة المبلَّغة (`REPORTED`):** الدالة `SECURITY DEFINER`، و`search_path = public, pg_temp`، ولا تفرض `created_at` خادمياً، ولا يوجد global advisory lock، و`EXECUTE` ممنوح لـ `service_role`.
- **تحليل المخاطر دون تهويل:**
  1. `SECURITY DEFINER` مع `search_path = public, pg_temp` قد يعرّض الدالة لخطر اختطاف مسار البحث (`search_path hijacking`) إذا استطاع دور ذو صلاحية منخفضة إنشاء كائنات في `public` أو `pg_temp` وكانت هناك أسماء دوال/جداول غير مؤهلة بالمخطط داخل جسم الدالة.
  2. ومع ذلك، **قابلية الاستغلال الفعلية (`Exploitability`) غير مثبتة بعد** لأنها تعتمد على: صلاحية `CREATE` في مخطط `public` للأدوار (`anon`, `authenticated`, `service_role`)، ومحتوى جسم الدالة (`pg_get_functiondef`)، ووجود أسماء غير مؤهلة، ومالك الدالة (`proowner`)، و`proacl`.
  3. **لا تُصنَّف الدالة بأنها `exploitable` أو `critical` في هذا التقرير حتى تكتمل الأدلة.**

### استعلامات التحقق القرائية المطلوبة في Phase 5A (للتوثيق فقط — لا تُنفَّذ هنا)

```sql
SELECT
  has_schema_privilege('anon', 'public', 'CREATE') AS anon_create,
  has_schema_privilege('authenticated', 'public', 'CREATE') AS authenticated_create,
  has_schema_privilege('service_role', 'public', 'CREATE') AS service_role_create;
```

```sql
SELECT
  p.proname,
  p.prosecdef,
  p.proowner::regrole AS function_owner,
  p.proacl,
  p.proconfig,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_execute,
  pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'deal_reports_throttle';
```

---

## 10. Claims/Evidence Production Status

- الجداول (`public.deal_claims`, `public.deal_claim_evidence`) والعرض (`public.publishable_claims`) والدوال (`public.claim_evidence_status(uuid)`, `public.claim_is_publishable(uuid)`) **غير موجودة في الإنتاج** (`NOT APPLIED — VERIFIED` وفق فحص المالك المبلَّغ بتاريخ `2026-12-16`).
- التطبيق (`src/lib/loadResources.ts`) لا يستعلم هذه الطبقة (`VERIFIED`).
- موثَّق بشكل مستقل في [PR #112](https://github.com/amiraq1/amnabd-deals-web/pull/112) (`docs/claims-evidence-status.md`).

---

## 11. Migration Repair Authorization & Owner Decision

> **Owner Decision: NO MIGRATION REPAIR AUTHORIZED AT PRESENT.**
>
> This prohibition applies to all ten migrations, including migrations whose database effects are confirmed to exist. Technical equivalence does not constitute authorization to mutate `supabase_migrations.schema_migrations`.
>
> No `supabase migration repair` command may be executed unless the project owner issues a new, explicit authorization for a separately reviewed operation.

- **تطبيق القرار على الهجرة #3 (`20261017171000_add_icon_url_to_deals.sql`):**
  - رغم تأكيد المالك (`OWNER-PROVIDED DIRECT PRODUCTION QUERY RESULTS — 2026-12-16`) أن عمود `deals.icon_url` موجود ونوعه وقيمه مطابقة لأثر الهجرة (التي تشمل إضافة العمود وعشر جمل `UPDATE`)، فإن **`migration repair` ممنوع بقرار المالك حالياً**.
  - **ملاحظة جوهرية:** `migration repair` يعدّل جدول سجل الهجرات (`supabase_migrations.schema_migrations`) فقط ولا ينفذ SQL الخاص بالهجرة، ومع ذلك يظل تعديلاً لحالة إدارة المخطط ولا يُستنتج جوازه من اكتمال الأدلة التقنية.

---

## 12. Risk Register (with Evidence Confidence)

| Finding ID | Description | Impact | Likelihood / Exploitability Confidence | Evidence Level | Priority | Required Validation | Recommended Remediation |
|---|---|---|---|---|---|---|---|
| `DRIFT-01` | `deal_reports_throttle()` في الإنتاج بـ `SECURITY DEFINER` و`search_path = public, pg_temp` ودون فرض `created_at` أو القفل العام. | خطر تسريع غير مضبوط أو تجاوز حدود البلاغات، واحتمال خطر `search_path` حسب جسم الدالة وصلاحيات `public`. | غير محسوم (`Exploitability`: بحاجة لإثبات `CREATE` و`pg_get_functiondef`) | `REPORTED` (تحقق Phase 4) | **عالية (تحقيق أولاً)** | تشغيل استعلامَي Phase 5A القرائيَّين (فحص `CREATE` و`pg_proc`). | هجرة تصحيحية جديدة في Phase 5B عبر Staging لضبط `search_path = pg_catalog` وفرض `created_at` والقفل العام. |
| `DRIFT-02` | `schema_migrations` يحتوي 4 نسخ غير مطابقة للمستودع دون استخراج `statements`. | فشل أو سلوك غير متوقع عند استخدام أدوات Supabase CLI القياسية. | مؤكد وجود الانحراف | `REPORTED` | **عالية** | استخراج `version, name, statements` من `schema_migrations`. | Phase 5D: توثيق التاريخ الحقيقي ومقارنة SQL دون تنفيذ `repair` (ممنوع بقرار المالك). |
| `DRIFT-03` | `site_config` في الإنتاج (`id integer=1`, `updated_at`, بلا `overview`) يختلف عن `20261017074946`. | تعارض توقعات البنية، وخطر فشل أي إعادة تشغيل تاريخية. | مؤكد وجود الاختلاف | `REPORTED` + `VERIFIED` (SQL/الكود) | **متوسطة–عالية** | فحص أعمدة `site_config` وسياساته واستعلام الواجهة الفعلي. | هجرة تصحيحية مستقلة فقط بعد التحقق من توافق التطبيق والبيانات (دون إسقاط/إعادة إنشاء). |
| `DRIFT-04` | `deal_reports`: `note <= 500`، غياب `reason` enum، `WITH CHECK (true)`، غياب `deal_slug` FK. | ضعف التحقق على مستوى القاعدة وإمكانية صفوف يتيمة في `deal_reports`. | متوسط (التأثير المرجعي مؤكد عند غياب FK) | `REPORTED` | **متوسطة** | فحص `pg_constraint`، `pg_policies`، والصفوف اليتيمة. | Phase 5C: هجرة تصحيحية منفصلة عبر Staging بعد فحص البيانات القائمة. |
| `DRIFT-05` | `20261020150000` (Phase 0): `deals.status` يفتقد `DEFAULT 'verifying'`. | أي إدخال جديد بدون `status` قد لا يأخذ `verifying` افتراضياً. | منخفض–متوسط | `REPORTED` | **منخفضة–متوسطة** | فحص `column_default` على `deals.status` و`use_cases`. | هجرة تصحيحية خفيفة لضبط `DEFAULT 'verifying'` عبر Staging. |
| `DRIFT-06` | `20261119190000...` على `main` ما زال يحوي `***` (مُصلَح في PR #111 غير المدموج). | فشل نحوي إذا نُفّذت سلسلة الهجرات من `main`؛ غير مؤثر حالياً على الإنتاج لغياب الدالتين. | مؤكد على `main` | `VERIFIED` | **منخفضة على الإنتاج / عالية على `main`** | مراجعة ودمج PR #111. | دمج PR #111 بموافقة المالك؛ وإبقاء Claims/Evidence غير مفعّلة. |

---

## 13. Remediation Roadmap (غير منفَّذة)

- **Phase 5A — Function Security Verification (قراءة فقط):**
  - قراءة تعريف `deal_reports_throttle()` كاملاً، ومراجعة صلاحيات `CREATE` على `public`، و`proowner`/`proacl`/`EXECUTE`، وسلوك الزناد. لا كتابة على الإنتاج.
- **Phase 5B — Staging Corrective Migration:**
  - فرع مستقل وهجرة جديدة (لا تعديل للملفات التاريخية)، مع `SET search_path = pg_catalog`، وتأهيل كامل للمخطط، واختبارات الصلاحيات والزناد والتزامن وفرض `created_at` على Staging، والتحقق من عدم كسر API/RLS.
- **Phase 5C — `deal_reports` Integrity:**
  - فحص الصفوف اليتيمة وقراءة أسماء القيود الفعلية في الإنتاج من `pg_constraint` (دون افتراض أسماء ملف المستودع `deals_slug_unique` / `deal_reports_slug_fk` على الإنتاج)، ودراسة إضافة FK، ومراجعة قيود `note`/`reason` وسياسة `INSERT` وصلاحيات الأعمدة في تصحيح منفصل.
- **Phase 5D — Migration History Reconciliation (تحقيق وتوثيق فقط):**
  - استخراج سجلات `version`, `name`, `statements` من `supabase_migrations.schema_migrations`.
  - تحديد هوية الإصدارات الأربعة غير المطابقة ومقارنة SQL الفعلي بملفات المستودع.
  - توثيق التاريخ الحقيقي للتنفيذ وإعداد توصية reconciliation دون تنفيذ `migration repair` (إذ يظل `repair` ممنوعاً بقرار المالك ما لم يصدر تفويض جديد صريح ومستقل).

---

## 14. Explicitly Prohibited Actions

- **ممنوع** تنفيذ `supabase migration repair` لأي هجرة (قرار المالك: `NO MIGRATION REPAIR AUTHORIZED AT PRESENT`).
- **ممنوع** تنفيذ `supabase db push`.
- **ممنوع** تنفيذ `supabase db reset`.
- **ممنوع** تنفيذ أي SQL DDL أو DML على Supabase Production.
- **ممنوع** إعادة تشغيل الهجرات التاريخية (خصوصاً `20261017074946` و`20261020150000`).

---

## 15. Outstanding Evidence / Read-only Checks

1. استعلام `SELECT version, name, statements FROM supabase_migrations.schema_migrations ORDER BY version;` على الإنتاج.
2. استعلامَا Phase 5A (صلاحيات `CREATE` على `public` + تعريف و`proacl`/`proconfig`/`proowner` لدالة `deal_reports_throttle`).
3. لقطة قرائية (`information_schema.columns`, `pg_constraint`, `pg_indexes`, `pg_policies`, `column_privileges`) لجداول `deals`, `usage_guides`, `site_config`, `deal_reports` — مع أخذ الأسماء الفعلية للقيود في الإنتاج من `pg_constraint` مباشرةً لا من ملف `20261023000001` (`deals_slug_unique`, `deal_reports_slug_fk`).
4. فحص وجود صفوف يتيمة في `deal_reports` (`LEFT JOIN deals`) قبل أي دراسة لإضافة FK.
5. إتاحة ملف `docs/audits/2026-12-supabase-migration-drift-reconciliation.md` داخل المستودع إن رغب المالك في أرشفته، أو الاكتفاء بهذا التقرير المحدَّث في PR #113.

---

## 16. Final Audit Verdict

- **تحديث PR #113 (التوثيق والتدقيق):** `READY FOR OWNER APPROVAL` (بانتظار مراجعة المالك وCI).
- **تنفيذ `supabase migration repair` (لجميع الهجرات العشر بما فيها #3):** **`NO MIGRATION REPAIR AUTHORIZED AT PRESENT`** (ممنوع بقرار المالك؛ ثبوت الأثر التقني لا يساوي تفويضاً بتعديل `schema_migrations`).
- **مواءمة قاعدة الإنتاج وتصحيح `deal_reports_throttle`:** `BLOCKED — NEEDS EVIDENCE` (يتطلب إكمال جرد Phase 5A القرائي واختبار Staging وموافقة المالك).
