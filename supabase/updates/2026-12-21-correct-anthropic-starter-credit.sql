-- Owner-applied correction for the two Anthropic starter-credit records.
-- Checked against Anthropic's official pricing FAQ on 2026-12-21:
--   https://platform.claude.com/docs/en/about-claude/pricing
-- The FAQ states: "The Claude API has no free tier or self-serve trial, and
-- new accounts don't include free credits." Paid credits start at $5 USD.
--
-- This file updates existing rows only. It performs no inserts or deletions.
-- It is an operator update under supabase/updates/, not a migration, and it
-- must be reviewed and applied by the project owner through an approved path.
-- The update runs inside one transaction and aborts unless it updates exactly
-- the two expected rows.

begin;

do $guard$
declare
  updated_rows integer;
begin

with corrections as (
  select *
  from jsonb_to_recordset($corrections$
[
  {
    "slug": "anthropic-api-starter-credit",
    "name_ar": "Anthropic API — لا يوجد رصيد مجاني للحسابات الجديدة (أرصدة مدفوعة فقط)",
    "name_en": "Anthropic API — No Free Starter Credit for New Accounts (Paid Credits Only)",
    "description_ar": "تنص وثائق Anthropic الرسمية على أن Claude API لا يوفّر طبقة مجانية أو تجربة ذاتية الخدمة، وأن الحسابات الجديدة لا تتضمن أرصدة مجانية. يبدأ الحد الأدنى لشراء الأرصدة المدفوعة من 5 دولارات أمريكية. العراق مدرج ضمن مناطق API المدعومة، لكن ذلك لا يمنح رصيدًا مجانيًا. تم التحقق من هذه الصفحة في 2026-12-21.",
    "description_en": "Anthropic's official documentation states that the Claude API has no free tier or self-serve trial, and that new accounts do not include free credits. Paid credits start at a $5 USD minimum purchase. Iraq is listed among API-supported regions, but that does not grant free credit. Checked on 2026-12-21.",
    "category": {
      "value": "api",
      "legacy_value": "api",
      "review_status": "reviewed"
    },
    "benefits": [],
    "eligibility": {
      "countries": {
        "status": "unknown",
        "values": []
      },
      "conditions": {
        "ar": "لا يوجد عرض رصيد مجاني للحسابات الجديدة وفق وثائق Anthropic الرسمية. العراق مدرج ضمن مناطق API المدعومة، والحد الأدنى لشراء الأرصدة المدفوعة هو 5 دولارات. توثيق Claude يطلب التحقق الهاتفي عند إنشاء حساب Claude، لكن ذلك لا ينشئ عرض رصيد.",
        "en": "There is no free starter-credit offer for new accounts according to Anthropic's official documentation. Iraq is listed as an API-supported region, and paid credits start at a $5 USD minimum purchase. Claude account documentation requires phone verification, but that does not create a credit offer."
      },
      "new_account": "unknown",
      "card_required": "unknown",
      "applicant_type": "unknown",
      "open_to_all": "unknown",
      "phone_required": "unknown"
    },
    "pricing": {
      "currency": "USD",
      "offer_price": null,
      "billing_cycle": "unknown",
      "original_price": null
    },
    "registration": {
      "deadline": {
        "date": null,
        "status": "unknown"
      },
      "credit_validity": {
        "unit": null,
        "status": "unknown",
        "duration": null
      }
    },
    "official_sources": [
      {
        "url": "https://platform.claude.com/docs/en/about-claude/pricing",
        "title": "Anthropic API pricing FAQ",
        "claims": [
          {
            "field": "description_en",
            "value": "No free tier or self-serve trial; new accounts do not include free credits",
            "evidence": "The pricing FAQ says: \"The Claude API has no free tier or self-serve trial, and new accounts don’t include free credits.\" It also lists buying credits with a $5 USD minimum purchase or claiming monthly API credits included with a Claude Max, Ultra, or Team plan. Accessed 2026-12-21."
          }
        ],
        "context": "Accessed 2026-12-21. The FAQ directly contradicts the earlier starter-credit claim."
      },
      {
        "url": "https://platform.claude.com/docs/en/api/supported-regions",
        "title": "Anthropic API supported regions",
        "claims": [
          {
            "field": "eligibility.countries",
            "value": "Iraq listed as an API-supported region",
            "evidence": "Iraq is explicitly listed among the countries, regions, and territories Anthropic can support API access from. This is API availability, not eligibility for a credit offer. Accessed 2026-12-21."
          }
        ],
        "context": "Accessed 2026-12-21."
      },
      {
        "url": "https://support.claude.com/en/articles/8287232-verify-your-phone-number",
        "title": "Claude phone verification",
        "claims": [
          {
            "field": "eligibility.phone_required",
            "value": "Phone verification is required to create a Claude account",
            "evidence": "When you first create a Claude account, you’ll be asked to enter your phone number from a supported location to receive a verification code. This article does not describe any free API credit offer. Accessed 2026-12-21."
          }
        ],
        "context": "Accessed 2026-12-21."
      }
    ],
    "get_offer": {
      "url": "https://platform.claude.com/spending/billing",
      "type": "official",
      "label": {
        "ar": "وحدة تحكم Anthropic — شراء أرصدة مدفوعة",
        "en": "Anthropic Console — buy paid credits"
      }
    },
    "review": {
      "notes": {
        "ar": "تتحقق هذه المراجعة من وثائق Anthropic الرسمية بتاريخ 2026-12-21: لا توجد طبقة مجانية أو تجربة ذاتية الخدمة، والحسابات الجديدة لا تتضمن أرصدة مجانية. أُزيل وصف العرض كرصيد مجاني، ومُنع نشر ادعاء $5 أو 14 يومًا.",
        "en": "Reviewed against Anthropic's official documentation on 2026-12-21: there is no free tier or self-serve trial, and new accounts do not include free credits. The free-starter-credit claim was contradicted and is no longer publishable; $5 and 14-day claims remain excluded."
      },
      "reviewed_on": "2026-12-21",
      "verified_on": null,
      "offer_status": "expired",
      "unknown_fields": [
        "eligibility.applicant_type",
        "eligibility.card_required",
        "eligibility.countries",
        "eligibility.new_account",
        "eligibility.open_to_all",
        "eligibility.phone_required",
        "pricing.billing_cycle",
        "registration.credit_validity",
        "registration.deadline"
      ],
      "verification_status": "unsupported",
      "verdict": "unsupported"
    },
    "status": "expired",
    "ends_at": null
  },
  {
    "slug": "claude-api-free-trial-credits-new-users",
    "name_ar": "Claude API — لا توجد أرصدة تجريبية مجانية للحسابات الجديدة (أرصدة مدفوعة فقط)",
    "name_en": "Claude API — No Free Trial Credits for New Accounts (Paid Credits Only)",
    "description_ar": "تنص وثائق Anthropic الرسمية على أن Claude API لا يوفّر طبقة مجانية أو تجربة ذاتية الخدمة، وأن الحسابات الجديدة لا تتضمن أرصدة مجانية. يبدأ الحد الأدنى لشراء الأرصدة المدفوعة من 5 دولارات أمريكية. العراق مدرج ضمن مناطق API المدعومة، لكن ذلك لا يمنح رصيدًا مجانيًا. تم التحقق من هذه الصفحة في 2026-12-21.",
    "description_en": "Anthropic's official documentation states that the Claude API has no free tier or self-serve trial, and that new accounts do not include free credits. Paid credits start at a $5 USD minimum purchase. Iraq is listed among API-supported regions, but that does not grant free credit. Checked on 2026-12-21.",
    "category": {
      "value": "api",
      "review_status": "reviewed"
    },
    "benefits": [],
    "eligibility": {
      "countries": {
        "status": "unknown",
        "values": []
      },
      "conditions": {
        "ar": "لا يوجد عرض رصيد تجريبي مجاني للحسابات الجديدة وفق وثائق Anthropic الرسمية. العراق مدرج ضمن مناطق API المدعومة، والحد الأدنى لشراء الأرصدة المدفوعة هو 5 دولارات. توثيق Claude يطلب التحقق الهاتفي عند إنشاء حساب Claude، لكن ذلك لا ينشئ عرض رصيد.",
        "en": "There is no free trial-credit offer for new accounts according to Anthropic's official documentation. Iraq is listed as an API-supported region, and paid credits start at a $5 USD minimum purchase. Claude account documentation requires phone verification, but that does not create a credit offer."
      },
      "new_account": "unknown",
      "card_required": "unknown",
      "applicant_type": "unknown",
      "open_to_all": "unknown",
      "phone_required": "unknown"
    },
    "pricing": {
      "currency": "USD",
      "offer_price": null,
      "billing_cycle": "unknown",
      "original_price": null
    },
    "registration": {
      "deadline": {
        "date": null,
        "status": "unknown"
      },
      "credit_validity": {
        "unit": null,
        "status": "unknown",
        "duration": null
      }
    },
    "official_sources": [
      {
        "url": "https://platform.claude.com/docs/en/about-claude/pricing",
        "title": "Anthropic API pricing FAQ",
        "claims": [
          {
            "field": "description_en",
            "value": "No free tier or self-serve trial; new accounts do not include free credits",
            "evidence": "The pricing FAQ says: \"The Claude API has no free tier or self-serve trial, and new accounts don’t include free credits.\" It also lists buying credits with a $5 USD minimum purchase or claiming monthly API credits included with a Claude Max, Ultra, or Team plan. Accessed 2026-12-21."
          }
        ],
        "context": "Accessed 2026-12-21. The FAQ directly contradicts the earlier trial-credit claim."
      },
      {
        "url": "https://platform.claude.com/docs/en/api/supported-regions",
        "title": "Anthropic API supported regions",
        "claims": [
          {
            "field": "eligibility.countries",
            "value": "Iraq listed as an API-supported region",
            "evidence": "Iraq is explicitly listed among the countries, regions, and territories Anthropic can support API access from. This is API availability, not eligibility for a credit offer. Accessed 2026-12-21."
          }
        ],
        "context": "Accessed 2026-12-21."
      }
    ],
    "get_offer": {
      "url": "https://platform.claude.com/spending/billing",
      "type": "official",
      "label": {
        "ar": "وحدة تحكم Anthropic — شراء أرصدة مدفوعة",
        "en": "Anthropic Console — buy paid credits"
      }
    },
    "review": {
      "notes": {
        "ar": "تتحقق هذه المراجعة من وثائق Anthropic الرسمية بتاريخ 2026-12-21: لا توجد طبقة مجانية أو تجربة ذاتية الخدمة، والحسابات الجديدة لا تتضمن أرصدة مجانية. أُزيل وصف العرض كأرصدة تجريبية مجانية.",
        "en": "Reviewed against Anthropic's official documentation on 2026-12-21: there is no free tier or self-serve trial, and new accounts do not include free credits. The trial-credit claim was contradicted and is no longer publishable."
      },
      "reviewed_on": "2026-12-21",
      "verified_on": null,
      "offer_status": "expired",
      "unknown_fields": [
        "eligibility.applicant_type",
        "eligibility.card_required",
        "eligibility.countries",
        "eligibility.new_account",
        "eligibility.open_to_all",
        "eligibility.phone_required",
        "pricing.billing_cycle",
        "registration.credit_validity",
        "registration.deadline"
      ],
      "verification_status": "unsupported",
      "verdict": "unsupported"
    },
    "status": "expired",
    "ends_at": null
  }
]
$corrections$::jsonb) as x(
    slug text,
    name_ar text,
    name_en text,
    description_ar text,
    description_en text,
    category jsonb,
    benefits jsonb,
    eligibility jsonb,
    pricing jsonb,
    registration jsonb,
    official_sources jsonb,
    get_offer jsonb,
    review jsonb,
    status text,
    ends_at timestamptz
  )
),
  updated as (
    update public.deals as d
    set
  name_ar = c.name_ar,
  name_en = c.name_en,
  description_ar = c.description_ar,
  description_en = c.description_en,
  category = c.category,
  benefits = c.benefits,
  eligibility = c.eligibility,
  pricing = c.pricing,
  registration = c.registration,
  official_sources = c.official_sources,
  get_offer = c.get_offer,
  review = c.review,
  status = c.status,
  ends_at = c.ends_at
    from corrections as c
    where d.slug = c.slug
    returning d.slug
  )
  select count(*) into updated_rows from updated;

  if updated_rows <> 2 then
    raise exception 'Anthropic correction aborted: expected exactly 2 rows, updated %', updated_rows;
  end if;
end
$guard$;

commit;
