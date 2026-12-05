# Schéma Supabase (public)

Généré depuis l'API REST de Supabase (OpenAPI) le 2026-12-05. Colonnes, types, obligatoire, clés primaires et étrangères uniquement : pas d'index, de contraintes d'unicité ni de code des fonctions.

## ad_labels

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| workspace_id | uuid | oui |  | clé primaire |
| campaign | text | oui |  | clé primaire |
| label | text | oui |  |  |

## ad_spend

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| workspace_id | uuid | oui |  |  |
| campaign | text | oui |  |  |
| amount | numeric | oui | 0 |  |
| updated_at | timestamp with time zone | oui | now() |  |
| period_from | date |  |  |  |
| period_to | date |  |  |  |

## ai_generations

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid |  |  | → landing_pages.id |
| version_id | uuid |  |  | → landing_page_versions.id |
| product_id | uuid |  |  | → products.id |
| requested_by | uuid |  |  | → users.id |
| provider | public.ai_provider (ANTHROPIC, META) | oui | ANTHROPIC |  |
| model | text | oui |  |  |
| mode | public.ai_mode (GENERATE_PAGE, EDIT_PAGE, COPY, IMAGE_ANALYSIS) | oui |  |  |
| status | public.ai_status (PENDING, SUCCEEDED, INVALID_OUTPUT, FAILED) | oui | PENDING |  |
| user_prompt | text |  |  |  |
| input | jsonb | oui |  |  |
| output | jsonb |  |  |  |
| patch | jsonb |  |  |  |
| validation_errors | jsonb |  |  |  |
| error | text |  |  |  |
| input_tokens | integer |  |  |  |
| output_tokens | integer |  |  |  |
| cost_usd | numeric |  |  |  |
| latency_ms | integer |  |  |  |
| retry_count | integer | oui | 0 |  |
| created_at | timestamp with time zone | oui | now() |  |
| completed_at | timestamp with time zone |  |  |  |

## analytics_events

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid | oui |  | → landing_pages.id |
| event | public.analytics_event (page_view, view_content, scroll_25, scroll_50, scroll_75, scroll_100, cta_click, whatsapp_click, form_start, form_submit, purchase) | oui |  |  |
| occurred_at | timestamp with time zone | oui | now() | clé primaire |
| session_id | text | oui |  |  |
| visitor_id | text |  |  |  |
| event_id | text |  |  |  |
| path | text |  |  |  |
| referrer | text |  |  |  |
| utm_source | text |  |  |  |
| utm_medium | text |  |  |  |
| utm_campaign | text |  |  |  |
| utm_content | text |  |  |  |
| utm_term | text |  |  |  |
| fbclid | text |  |  |  |
| device | public.device_type (mobile, tablet, desktop, bot, unknown) | oui | unknown |  |
| browser | text |  |  |  |
| os | text |  |  |  |
| country | character |  |  |  |
| city | text |  |  |  |
| value | numeric |  |  |  |
| currency | character |  |  |  |
| metadata | jsonb | oui |  |  |

## audit_logs

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| actor_user_id | uuid |  |  | → users.id |
| action | text | oui |  |  |
| entity_type | text | oui |  |  |
| entity_id | uuid |  |  |  |
| summary | text |  |  |  |
| changes | jsonb | oui |  |  |
| ip_hash | text |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |

## cities

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| country | character | oui | 'MA'::bpchar |  |
| name | text | oui |  |  |
| name_ar | text |  |  |  |
| name_fr | text |  |  |  |
| region | text |  |  |  |
| postal_code | text |  |  |  |
| aliases | text[] | oui |  |  |
| is_active | boolean | oui | True |  |
| created_at | timestamp with time zone | oui | now() |  |

## daily_page_stat_breakdowns

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid | oui |  | → landing_pages.id |
| stat_date | date | oui |  |  |
| dimension | public.stat_dimension (SOURCE, MEDIUM, CAMPAIGN, DEVICE, CITY, COUNTRY, REFERRER) | oui |  |  |
| dimension_value | text | oui |  |  |
| sessions | integer | oui | 0 |  |
| page_views | integer | oui | 0 |  |
| form_submits | integer | oui | 0 |  |
| leads_count | integer | oui | 0 |  |
| orders_count | integer | oui | 0 |  |
| confirmed_count | integer | oui | 0 |  |
| delivered_count | integer | oui | 0 |  |
| revenue | numeric | oui | 0 |  |
| currency | character | oui | 'MAD'::bpchar |  |
| computed_at | timestamp with time zone | oui | now() |  |

## daily_page_stats

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid | oui |  | → landing_pages.id |
| stat_date | date | oui |  |  |
| page_views | integer | oui | 0 |  |
| unique_visitors | integer | oui | 0 |  |
| sessions | integer | oui | 0 |  |
| scroll_50 | integer | oui | 0 |  |
| scroll_100 | integer | oui | 0 |  |
| cta_clicks | integer | oui | 0 |  |
| whatsapp_clicks | integer | oui | 0 |  |
| form_starts | integer | oui | 0 |  |
| form_submits | integer | oui | 0 |  |
| leads_count | integer | oui | 0 |  |
| orders_count | integer | oui | 0 |  |
| confirmed_count | integer | oui | 0 |  |
| delivered_count | integer | oui | 0 |  |
| returned_count | integer | oui | 0 |  |
| cancelled_count | integer | oui | 0 |  |
| revenue | numeric | oui | 0 |  |
| delivered_revenue | numeric | oui | 0 |  |
| currency | character | oui | 'MAD'::bpchar |  |
| computed_at | timestamp with time zone | oui | now() |  |
| shipped_count | integer | oui | 0 |  |

## delivery_companies

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| name | text | oui |  |  |
| code | text | oui |  |  |
| country | character | oui | 'MA'::bpchar |  |
| api_base_url | text |  |  |  |
| credentials_encrypted | bytea |  |  |  |
| settings | jsonb | oui |  |  |
| is_active | boolean | oui | True |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## delivery_sync_jobs

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| order_id | uuid | oui |  | → orders.id |
| delivery_company_id | uuid | oui |  | → delivery_companies.id |
| status | text | oui | PENDING |  |
| attempts | integer | oui | 0 |  |
| available_at | timestamp with time zone | oui | now() |  |
| locked_at | timestamp with time zone |  |  |  |
| last_error | text |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## domains

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid |  |  | → landing_pages.id |
| hostname | public.citext | oui |  |  |
| type | public.domain_type (SUBDOMAIN, CUSTOM) | oui | SUBDOMAIN |  |
| is_primary | boolean | oui | True |  |
| verification_status | public.verification_status (PENDING, VERIFYING, VERIFIED, FAILED) | oui | PENDING |  |
| verification_token | text |  |  |  |
| verification_method | text |  |  |  |
| verified_at | timestamp with time zone |  |  |  |
| ssl_status | public.ssl_status (PENDING, ISSUED, FAILED, NOT_APPLICABLE) | oui | PENDING |  |
| vercel_domain_id | text |  |  |  |
| last_error | text |  |  |  |
| last_checked_at | timestamp with time zone |  |  |  |
| created_by | uuid |  |  | → users.id |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## landing_page_sections

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid | oui |  | → landing_pages.id |
| version_id | uuid | oui |  | → landing_page_versions.id |
| section_key | text | oui |  |  |
| type | text | oui |  |  |
| position | integer | oui |  |  |
| is_visible | boolean | oui | True |  |
| props | jsonb | oui |  |  |
| created_at | timestamp with time zone | oui | now() |  |

## landing_page_versions

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid | oui |  | → landing_pages.id |
| version_number | integer | oui |  |  |
| config | jsonb | oui |  |  |
| schema_version | integer | oui | 1 |  |
| label | text |  |  |  |
| notes | text |  |  |  |
| source | public.version_source (MANUAL, AI_GENERATE, AI_EDIT, TEMPLATE, DUPLICATE, RESTORE) | oui | MANUAL |  |
| is_draft | boolean | oui | False |  |
| created_from_id | uuid |  |  | → landing_page_versions.id |
| created_by | uuid |  |  | → users.id |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## landing_pages

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| product_id | uuid |  |  | → products.id |
| template_id | uuid |  |  | → templates.id |
| name | text | oui |  |  |
| slug | public.citext | oui |  |  |
| status | public.landing_page_status (DRAFT, PUBLISHED, PAUSED, ARCHIVED) | oui | DRAFT |  |
| locale | text | oui | ar-MA |  |
| currency | character | oui | 'MAD'::bpchar |  |
| whatsapp_phone | text |  |  |  |
| whatsapp_message | text |  |  |  |
| seo | jsonb | oui |  |  |
| thumbnail_media_id | uuid |  |  | → media.id |
| duplicated_from_id | uuid |  |  | → landing_pages.id |
| published_at | timestamp with time zone |  |  |  |
| archived_at | timestamp with time zone |  |  |  |
| created_by | uuid |  |  | → users.id |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |
| published_version_id | uuid |  |  | → landing_page_versions.id |
| draft_version_id | uuid |  |  | → landing_page_versions.id |

## lead_status_history

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| lead_id | uuid | oui |  | → leads.id |
| from_status | public.lead_status (NEW, CONTACTED, CONFIRMED, NO_ANSWER, CALL_BACK, CANCELLED, SHIPPED, DELIVERED, RETURNED) |  |  |  |
| to_status | public.lead_status (NEW, CONTACTED, CONFIRMED, NO_ANSWER, CALL_BACK, CANCELLED, SHIPPED, DELIVERED, RETURNED) | oui |  |  |
| changed_by | uuid |  |  | → users.id |
| note | text |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |

## leads

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid |  |  | → landing_pages.id |
| landing_page_version_id | uuid |  |  | → landing_page_versions.id |
| product_id | uuid |  |  | → products.id |
| full_name | text | oui |  |  |
| phone_raw | text | oui |  |  |
| phone_e164 | text | oui |  |  |
| email | public.citext |  |  |  |
| city_id | uuid |  |  | → cities.id |
| city_name | text |  |  |  |
| address | text |  |  |  |
| postal_code | text |  |  |  |
| quantity | integer | oui | 1 |  |
| unit_price | numeric | oui |  |  |
| shipping_price | numeric | oui | 0 |  |
| discount | numeric | oui | 0 |  |
| total_price | numeric | oui |  |  |
| currency | character | oui | 'MAD'::bpchar |  |
| offer_snapshot | jsonb | oui |  |  |
| status | public.lead_status (NEW, CONTACTED, CONFIRMED, NO_ANSWER, CALL_BACK, CANCELLED, SHIPPED, DELIVERED, RETURNED) | oui | NEW |  |
| assigned_to | uuid |  |  | → users.id |
| notes | text |  |  |  |
| contacted_at | timestamp with time zone |  |  |  |
| confirmed_at | timestamp with time zone |  |  |  |
| is_duplicate | boolean | oui | False |  |
| duplicate_of_id | uuid |  |  | → leads.id |
| session_id | text |  |  |  |
| utm_source | text |  |  |  |
| utm_medium | text |  |  |  |
| utm_campaign | text |  |  |  |
| utm_content | text |  |  |  |
| utm_term | text |  |  |  |
| fbclid | text |  |  |  |
| referrer | text |  |  |  |
| landing_url | text |  |  |  |
| device | public.device_type (mobile, tablet, desktop, bot, unknown) | oui | unknown |  |
| ip_hash | text |  |  |  |
| user_agent | text |  |  |  |
| country | character |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |
| store_id | uuid |  |  | → stores.id |
| call_attempts | integer | oui | 0 |  |
| last_call_at | timestamp with time zone |  |  |  |
| callback_at | timestamp with time zone |  |  |  |

## license_keys

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| code_hash | text | oui |  |  |
| code_hint | text | oui |  |  |
| duration_months | integer | oui |  |  |
| price_mad | integer | oui |  |  |
| status | text | oui | available |  |
| note | text |  |  |  |
| created_by | uuid |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| used_by_workspace | uuid |  |  |  |
| used_by_user | uuid |  |  |  |
| used_at | timestamp with time zone |  |  |  |
| revoked_at | timestamp with time zone |  |  |  |

## media

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| uploaded_by | uuid |  |  | → users.id |
| kind | public.media_kind (IMAGE, VIDEO, DOCUMENT) | oui | IMAGE |  |
| bucket | text | oui | media |  |
| storage_path | text | oui |  |  |
| file_name | text | oui |  |  |
| mime_type | text | oui |  |  |
| byte_size | bigint | oui |  |  |
| width | integer |  |  |  |
| height | integer |  |  |  |
| duration_ms | integer |  |  |  |
| alt_text | text |  |  |  |
| checksum | text |  |  |  |
| source | public.media_source (UPLOAD, AI_GENERATED, IMPORT) | oui | UPLOAD |  |
| tags | text[] | oui |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## order_status_history

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| order_id | uuid | oui |  | → orders.id |
| source | text | oui | SYSTEM |  |
| status | text | oui |  |  |
| note | text |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |

## orders

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| lead_id | uuid | oui |  | → leads.id |
| landing_page_id | uuid |  |  | → landing_pages.id |
| product_id | uuid |  |  | → products.id |
| order_number | text | oui | public.next_order_number() |  |
| quantity | integer | oui |  |  |
| unit_price | numeric | oui |  |  |
| subtotal | numeric | oui |  |  |
| shipping_price | numeric | oui | 0 |  |
| discount | numeric | oui | 0 |  |
| total | numeric | oui |  |  |
| currency | character | oui | 'MAD'::bpchar |  |
| payment_method | public.payment_method (COD, ONLINE, BANK_TRANSFER) | oui | COD |  |
| amount_collected | numeric |  |  |  |
| delivery_company_id | uuid |  |  | → delivery_companies.id |
| tracking_number | text |  |  |  |
| shipment_status | public.shipment_status (PENDING, PICKED_UP, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, FAILED, RETURNING, RETURNED, CANCELLED) | oui | PENDING |  |
| carrier_payload | jsonb | oui |  |  |
| confirmed_at | timestamp with time zone |  |  |  |
| shipped_at | timestamp with time zone |  |  |  |
| delivered_at | timestamp with time zone |  |  |  |
| returned_at | timestamp with time zone |  |  |  |
| created_by | uuid |  |  | → users.id |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |
| carrier_city_id | text |  |  |  |
| carrier_city_name | text |  |  |  |
| store_id | uuid |  |  | → stores.id |
| assigned_to | uuid |  |  |  |
| assigned_at | timestamp with time zone |  |  |  |
| utm_source | text |  |  |  |
| utm_medium | text |  |  |  |
| utm_campaign | text |  |  |  |
| utm_term | text |  |  |  |
| utm_content | text |  |  |  |

## phone_blacklist

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  |  |
| phone_e164 | text | oui |  |  |
| reason | text |  |  |  |
| created_by | uuid |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |

## pixels

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid |  |  | → landing_pages.id |
| provider | public.tracking_provider (META, TIKTOK, SNAPCHAT, GOOGLE) | oui | META |  |
| pixel_id | text | oui |  |  |
| is_enabled | boolean | oui | True |  |
| events | jsonb | oui |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## product_images

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| product_id | uuid | oui |  | → products.id |
| media_id | uuid | oui |  | → media.id |
| position | integer | oui | 0 |  |
| alt_text | text |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |

## products

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| name | text | oui |  |  |
| slug | public.citext | oui |  |  |
| sku | text |  |  |  |
| description | text |  |  |  |
| short_description | text |  |  |  |
| price | numeric | oui |  |  |
| compare_at_price | numeric |  |  |  |
| cost_price | numeric |  |  |  |
| currency | character | oui | 'MAD'::bpchar |  |
| primary_media_id | uuid |  |  | → media.id |
| features | jsonb | oui |  |  |
| benefits | jsonb | oui |  |  |
| specifications | jsonb | oui |  |  |
| target_audience | text |  |  |  |
| is_active | boolean | oui | True |  |
| archived_at | timestamp with time zone |  |  |  |
| created_by | uuid |  |  | → users.id |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |
| image_urls | jsonb | oui |  |  |

## public_order_rate_limits

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| key_hash | text | oui |  | clé primaire |
| window_start | timestamp with time zone | oui |  | clé primaire |
| request_count | integer | oui | 1 |  |

## shipping_rates

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| delivery_company_id | uuid | oui |  | → delivery_companies.id |
| city_id | uuid | oui |  | → cities.id |
| delivery_price | numeric | oui |  |  |
| return_price | numeric | oui | 0 |  |
| currency | character | oui | 'MAD'::bpchar |  |
| estimated_days_min | integer |  |  |  |
| estimated_days_max | integer |  |  |  |
| is_active | boolean | oui | True |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## sourcing_channels

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| username | text | oui |  |  |
| title | text |  |  |  |
| photo_url | text |  |  |  |
| description | text |  |  |  |
| active | boolean | oui | True |  |
| last_post_id | bigint |  |  |  |
| last_synced_at | timestamp with time zone |  |  |  |
| last_error | text |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| display_name | text |  |  |  |

## sourcing_posts

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| channel_id | uuid | oui |  | → sourcing_channels.id |
| post_id | bigint | oui |  |  |
| url | text | oui |  |  |
| posted_at | timestamp with time zone |  |  |  |
| text | text |  |  |  |
| photos | text[] | oui |  |  |
| has_video | boolean | oui | False |  |
| is_product | boolean | oui | True |  |
| name | text |  |  |  |
| category | text |  |  |  |
| price | numeric |  |  |  |
| min_qty | integer |  |  |  |
| phone | text |  |  |  |
| extracted_by | text | oui | regex |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## store_contact_messages

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| store_id | uuid | oui |  | → stores.id |
| name | text | oui |  |  |
| email | text |  |  |  |
| phone | text |  |  |  |
| subject | text | oui |  |  |
| message | text | oui |  |  |
| status | text | oui | NEW |  |
| created_at | timestamp with time zone | oui | now() |  |

## stores

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| name | text | oui |  |  |
| slug | text | oui |  |  |
| template_id | text | oui | free-01 |  |
| locale | text | oui | darija |  |
| status | text | oui | DRAFT |  |
| settings | jsonb | oui |  |  |
| published_at | timestamp with time zone |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |
| published_settings | jsonb |  |  |  |
| published_name | text |  |  |  |
| published_locale | text |  |  |  |
| published_template_id | text |  |  |  |

## templates

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid |  |  | → workspaces.id |
| name | text | oui |  |  |
| description | text |  |  |  |
| category | text |  |  |  |
| industry | text |  |  |  |
| locale | text | oui | ar-MA |  |
| thumbnail_media_id | uuid |  |  | → media.id |
| config | jsonb | oui |  |  |
| schema_version | integer | oui | 1 |  |
| is_public | boolean | oui | False |  |
| usage_count | integer | oui | 0 |  |
| created_by | uuid |  |  | → users.id |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## tracking_integrations

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| landing_page_id | uuid |  |  | → landing_pages.id |
| provider | public.tracking_provider (META, TIKTOK, SNAPCHAT, GOOGLE) | oui | META |  |
| access_token_encrypted | bytea |  |  |  |
| dataset_id | text |  |  |  |
| test_event_code | text |  |  |  |
| is_enabled | boolean | oui | False |  |
| last_status | text |  |  |  |
| last_error | text |  |  |  |
| last_event_at | timestamp with time zone |  |  |  |
| settings | jsonb | oui |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## users

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui |  | clé primaire |
| email | public.citext | oui |  |  |
| full_name | text |  |  |  |
| avatar_url | text |  |  |  |
| phone | text |  |  |  |
| last_seen_at | timestamp with time zone |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |
| approval_status | text | oui | pending |  |
| is_platform_admin | boolean | oui | False |  |

## voice_profiles

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  |  |
| name | text | oui |  |  |
| gender | text | oui | m |  |
| ref_path | text | oui |  |  |
| ref_text | text | oui |  |  |
| seconds | numeric |  |  |  |
| consent_at | timestamp with time zone | oui |  |  |
| created_by | uuid |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |

## voiceover_lexicon

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| workspace_id | uuid | oui |  | clé primaire |
| words | jsonb | oui |  |  |
| updated_at | timestamp with time zone | oui | now() |  |

## voiceovers

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  |  |
| product_id | uuid |  |  |  |
| title | text |  |  |  |
| script | text | oui |  |  |
| tts_text | text | oui |  |  |
| voice | text | oui |  |  |
| provider | text | oui |  |  |
| speed | numeric | oui | 1 |  |
| audio_url | text | oui |  |  |
| seconds | numeric |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| parent_id | uuid |  |  |  |
| preset | text |  |  |  |
| exact | boolean | oui | False |  |
| settings | jsonb | oui |  |  |
| sentences | jsonb |  |  |  |
| gaps | jsonb |  |  |  |
| bounds | jsonb |  |  |  |
| wav_path | text |  |  |  |
| segments_path | text |  |  |  |
| quality | jsonb |  |  |  |

## workspace_integrations

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| workspace_id | uuid | oui |  | clé primaire, → workspaces.id |
| vercel_token_enc | text |  |  |  |
| supabase_url | text |  |  |  |
| supabase_anon_key_enc | text |  |  |  |
| openai_api_key_enc | text |  |  |  |
| updated_at | timestamp with time zone | oui | now() |  |
| meta_capi_token_enc | text |  |  |  |
| whatsapp_phone_number_id | text |  |  |  |
| whatsapp_access_token_enc | text |  |  |  |

## workspace_members

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | → workspaces.id |
| user_id | uuid | oui |  | → users.id |
| role | public.workspace_role (owner, admin, editor, agent, viewer) | oui | editor |  |
| invited_by | uuid |  |  | → users.id |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## workspace_subscriptions

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| workspace_id | uuid | oui |  | clé primaire, → workspaces.id |
| plan_code | text | oui | starter |  |
| status | text | oui | active |  |
| landing_limit | integer | oui | 50 |  |
| order_monthly_limit | integer |  |  |  |
| current_period_start | timestamp with time zone | oui | date_trunc('month'::text, now()) |  |
| current_period_end | timestamp with time zone | oui | (date_trunc('month'::text, now()) + '1 mon'::interval) |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## workspaces

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| name | text | oui |  |  |
| slug | public.citext | oui |  |  |
| default_country | character | oui | 'MA'::bpchar |  |
| default_currency | character | oui | 'MAD'::bpchar |  |
| default_locale | text | oui | ar-MA |  |
| timezone | text | oui | Africa/Casablanca |  |
| settings | jsonb | oui |  |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## youcan_connections

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | unique, → workspaces.id (cascade) |
| store_id | text |  |  |  |
| store_slug | text |  |  |  |
| access_token_enc | text |  |  | jeton chiffré |
| refresh_token_enc | text |  |  | jeton chiffré |
| token_expires_at | timestamp with time zone |  |  |  |
| scopes | text[] |  |  |  |
| hook_ids | jsonb | oui | '[]' |  |
| status | text | oui | connected | connected, importing, needs_reconnect, disconnected |
| backfill_since | timestamp with time zone |  |  |  |
| backfill_page | integer | oui | 1 |  |
| last_synced_at | timestamp with time zone |  |  |  |
| last_error | text |  |  |  |
| imported_count | integer | oui | 0 |  |
| skipped_count | integer | oui | 0 |  |
| created_at | timestamp with time zone | oui | now() |  |
| updated_at | timestamp with time zone | oui | now() |  |

## youcan_orders

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| id | uuid | oui | gen_random_uuid() | clé primaire |
| workspace_id | uuid | oui |  | unique avec youcan_order_id |
| connection_id | uuid | oui |  | → youcan_connections.id (cascade) |
| youcan_order_id | text | oui |  |  |
| youcan_ref | text |  |  |  |
| lead_id | uuid |  |  |  |
| order_ids | uuid[] | oui | '{}' |  |
| status | text | oui |  | imported, skipped, cancelled |
| reason | text |  |  |  |
| youcan_updated_at | timestamp with time zone |  |  |  |
| created_at | timestamp with time zone | oui | now() |  |

## youcan_products

| Colonne | Type | Obligatoire | Défaut | Note |
|---|---|---|---|---|
| workspace_id | uuid | oui |  | clé primaire (avec youcan_product_id) |
| youcan_product_id | text | oui |  | clé primaire (avec workspace_id) |
| product_id | uuid | oui |  | → products.id (cascade) |

## Fonctions (RPC)

- `ads_report`
- `analytics_dashboard_aggregate`
- `capture_public_order`
- `capture_public_store_order`
- `check_public_order_rate_limit`
- `claim_delivery_sync_jobs`
- `create_landing_product`
- `create_landing_product_for_workspace`
- `create_workspace`
- `enqueue_delivery_sync_job`
- `ensure_analytics_partitions`
- `get_workspace_integration_secrets`
- `has_workspace_role`
- `is_workspace_member`
- `next_order_number`
- `publish_landing_page_update`
- `refresh_daily_page_stats`
- `resolve_user_context`
- `save_workspace_integrations`
- `secure_analytics_partition`
- `shares_workspace_with`
- `show_limit`
- `show_trgm`
- `suggest_workspace_slug`
- `workspace_plan_usage`
