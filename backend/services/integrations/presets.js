/**
 * Built-in connector presets. Every preset is plain data for the generic HTTP engine (httpConnector.js):
 * adding a provider means adding an entry here, or creating a "custom" connector from the admin.
 *
 * Preset shape:
 *   key, category ('payment' | 'sms' | 'whatsapp'), label, description, docs_url
 *   native: true → sent by a dedicated service (WhatsApp), no HTTP connector to customize
 *   flow: 'push' (the client validates on their phone) | 'redirect' (hosted payment page)
 *   base_urls: { sandbox, live }          → available as {{base_url}} (overridable with settings.base_url)
 *   fields: [{ key, label, type, secret, required, default, options, help }]
 *           secret fields are stored encrypted and exposed as {{secrets.<key>}}, others as {{settings.<key>}}
 *   connector: { auth, operations: { initiate, status } | { send }, status_map, webhook }
 *   operation.sign: { header, secret, payload, format } adds an HMAC header computed from the rendered payload
 *
 * Template variables (see paymentService / smsService for the full list):
 *   payment: reference, request_id, amount, currency, phone (2376…), phone_e164 (+2376…), phone_local (6…),
 *            phone_operator (mtn | orange for Cameroon numbers, '' otherwise),
 *            description, customer_name, customer_email, merchant_name, callback_url, return_url,
 *            provider_reference
 *   sms:     to (2376…), to_e164 (+2376…), to_local, message, sender_id
 *   always:  settings.*, secrets.*, base_url, auth.token; in outputs/success: response.*, http_status
 *   webhook: body.*, query.*, headers.*
 */

const ENVIRONMENT_FIELD = {
  key: 'environment', label: 'Environnement', type: 'select', required: true, default: 'sandbox',
  options: [{ value: 'sandbox', label: 'Test (sandbox)' }, { value: 'live', label: 'Production' }]
};

const PRESETS = [
  // ───────────────────────────── Payment aggregators ─────────────────────────────
  {
    key: 'campay',
    category: 'payment',
    label: 'Campay',
    description: 'MTN Mobile Money et Orange Money Cameroun. Le client valide le paiement sur son téléphone.',
    docs_url: 'https://documenter.getpostman.com/view/2391374/T1LV8PVA',
    flow: 'push',
    base_urls: { sandbox: 'https://demo.campay.net/api', live: 'https://www.campay.net/api' },
    fields: [
      ENVIRONMENT_FIELD,
      { key: 'app_username', label: 'App username', type: 'text', required: true },
      { key: 'app_password', label: 'App password', type: 'password', secret: true, required: true }
    ],
    connector: {
      auth: {
        type: 'token',
        request: {
          method: 'POST', url: '{{base_url}}/token/', content_type: 'json',
          body: { username: '{{settings.app_username}}', password: '{{secrets.app_password}}' }
        },
        token: '{{response.token}}',
        ttl_seconds: 3000,
        header: 'Authorization',
        scheme: 'Token'
      },
      operations: {
        initiate: {
          method: 'POST', url: '{{base_url}}/collect/', content_type: 'json',
          body: {
            amount: '{{amount | int | string}}', currency: '{{currency}}', from: '{{phone}}',
            description: '{{description}}', external_reference: '{{reference}}'
          },
          success: { value: '{{response.reference}}', present: true },
          outputs: {
            provider_reference: '{{response.reference}}',
            message: 'Le client doit valider le paiement sur son téléphone ({{response.ussd_code}})',
            error: '{{response.message}}'
          }
        },
        status: {
          method: 'GET', url: '{{base_url}}/transaction/{{provider_reference}}/',
          outputs: { status: '{{response.status}}', amount: '{{response.amount}}', error: '{{response.reason}}' }
        }
      },
      status_map: { success: ['SUCCESSFUL'], failed: ['FAILED'], cancelled: [] },
      webhook: {
        signature: { type: 'none' },
        reference: ['{{query.external_reference}}', '{{body.external_reference}}'],
        provider_reference: ['{{query.reference}}', '{{body.reference}}'],
        status: ['{{query.status}}', '{{body.status}}'],
        confirm_with_status: true
      }
    }
  },
  {
    key: 'cinetpay',
    category: 'payment',
    label: 'CinetPay',
    description: 'Page de paiement hébergée : Mobile Money (MTN, Orange, Moov, Wave…) et cartes, zone CEMAC / UEMOA.',
    docs_url: 'https://docs.cinetpay.com/api/1.0-fr/checkout/initialisation',
    flow: 'redirect',
    base_urls: { sandbox: 'https://api-checkout.cinetpay.com/v2', live: 'https://api-checkout.cinetpay.com/v2' },
    fields: [
      { key: 'site_id', label: 'Site ID', type: 'text', required: true },
      { key: 'api_key', label: 'API key', type: 'password', secret: true, required: true },
      {
        key: 'channels', label: 'Moyens proposés', type: 'select', default: 'MOBILE_MONEY',
        options: [{ value: 'MOBILE_MONEY', label: 'Mobile Money uniquement' }, { value: 'ALL', label: 'Tous (Mobile Money, carte, wallet)' }]
      }
    ],
    connector: {
      auth: { type: 'none' },
      operations: {
        initiate: {
          method: 'POST', url: '{{base_url}}/payment', content_type: 'json',
          body: {
            apikey: '{{secrets.api_key}}', site_id: '{{settings.site_id}}', transaction_id: '{{reference}}',
            amount: '{{amount | int}}', currency: '{{currency}}', description: '{{description}}',
            notify_url: '{{callback_url}}', return_url: '{{return_url}}', channels: '{{settings.channels | default:MOBILE_MONEY}}',
            customer_phone_number: '{{phone}}', customer_name: '{{customer_name}}', customer_surname: '{{customer_name}}',
            customer_email: '{{customer_email}}'
          },
          success: { value: '{{response.code}}', in: ['201'] },
          outputs: {
            provider_reference: '{{response.data.payment_token}}',
            payment_url: '{{response.data.payment_url}}',
            error: '{{response.description | default:$response.message}}'
          }
        },
        status: {
          method: 'POST', url: '{{base_url}}/payment/check', content_type: 'json',
          body: { apikey: '{{secrets.api_key}}', site_id: '{{settings.site_id}}', transaction_id: '{{reference}}' },
          outputs: { status: '{{response.data.status}}', amount: '{{response.data.amount}}', error: '{{response.message}}' }
        }
      },
      status_map: { success: ['ACCEPTED'], failed: ['REFUSED'], cancelled: ['CANCELED', 'CANCELLED'] },
      webhook: {
        signature: { type: 'none' },
        reference: ['{{body.cpm_trans_id}}', '{{query.cpm_trans_id}}'],
        confirm_with_status: true
      }
    }
  },
  {
    key: 'notchpay',
    category: 'payment',
    label: 'Notch Pay',
    description: 'Mobile Money Cameroun (MTN, Orange) et cartes via une page de paiement Notch Pay.',
    docs_url: 'https://developer.notchpay.co',
    flow: 'redirect',
    base_urls: { sandbox: 'https://api.notchpay.co', live: 'https://api.notchpay.co' },
    fields: [
      { key: 'public_key', label: 'Clé publique (b.xxx / pk_test…)', type: 'password', secret: true, required: true, help: 'Une clé de test donne des paiements fictifs.' },
      { key: 'webhook_hash', label: 'Webhook hash', type: 'password', secret: true, help: 'Sert à vérifier la signature x-notch-signature des notifications.' }
    ],
    connector: {
      auth: { type: 'header', header: 'Authorization', value: '{{secrets.public_key}}' },
      operations: {
        initiate: {
          method: 'POST', url: '{{base_url}}/payments', content_type: 'json',
          body: {
            amount: '{{amount | int}}', currency: '{{currency}}', phone: '{{phone_e164}}', email: '{{customer_email}}',
            reference: '{{reference}}', callback: '{{return_url}}', description: '{{description}}'
          },
          success: { value: '{{response.authorization_url}}', present: true },
          outputs: {
            provider_reference: '{{response.transaction.reference}}',
            payment_url: '{{response.authorization_url}}',
            error: '{{response.message}}'
          }
        },
        status: {
          method: 'GET', url: '{{base_url}}/payments/{{provider_reference | default:$reference}}',
          outputs: { status: '{{response.transaction.status}}', amount: '{{response.transaction.amount}}', error: '{{response.message}}' }
        }
      },
      status_map: { success: ['complete', 'completed'], failed: ['failed', 'rejected'], cancelled: ['canceled', 'cancelled', 'expired'] },
      webhook: {
        signature: { type: 'hmac_sha256', header: 'x-notch-signature', secret: '{{secrets.webhook_hash}}', encoding: 'hex' },
        reference: ['{{body.data.merchant_reference}}', '{{body.data.trxref}}'],
        provider_reference: ['{{body.data.reference}}'],
        confirm_with_status: true
      }
    }
  },
  {
    key: 'flutterwave',
    category: 'payment',
    label: 'Flutterwave',
    description: 'Page de paiement Flutterwave : Mobile Money francophone (XAF / XOF), cartes.',
    docs_url: 'https://developer.flutterwave.com/docs/collecting-payments/standard',
    flow: 'redirect',
    base_urls: { sandbox: 'https://api.flutterwave.com/v3', live: 'https://api.flutterwave.com/v3' },
    fields: [
      { key: 'secret_key', label: 'Secret key (FLWSECK…)', type: 'password', secret: true, required: true },
      { key: 'secret_hash', label: 'Secret hash (webhook)', type: 'password', secret: true, help: 'Valeur saisie dans Settings → Webhooks, renvoyée dans l\'en-tête verif-hash.' },
      { key: 'payment_options', label: 'Moyens proposés', type: 'text', default: 'mobilemoneyfranco', help: 'Ex. mobilemoneyfranco, card' }
    ],
    connector: {
      auth: { type: 'bearer', token: '{{secrets.secret_key}}' },
      operations: {
        initiate: {
          method: 'POST', url: '{{base_url}}/payments', content_type: 'json',
          body: {
            tx_ref: '{{reference}}', amount: '{{amount}}', currency: '{{currency}}', redirect_url: '{{return_url}}',
            payment_options: '{{settings.payment_options | default:mobilemoneyfranco}}',
            customer: { email: '{{customer_email | default:client@recallvet.com}}', phonenumber: '{{phone}}', name: '{{customer_name}}' },
            customizations: { title: '{{merchant_name}}', description: '{{description}}' }
          },
          success: { value: '{{response.status}}', in: ['success'] },
          outputs: { payment_url: '{{response.data.link}}', error: '{{response.message}}' }
        },
        status: {
          method: 'GET', url: '{{base_url}}/transactions/verify_by_reference?tx_ref={{reference | urlencode}}',
          outputs: {
            status: '{{response.data.status}}', amount: '{{response.data.amount}}',
            provider_reference: '{{response.data.id}}', error: '{{response.message}}'
          }
        }
      },
      status_map: { success: ['successful'], failed: ['failed'], cancelled: ['cancelled'] },
      webhook: {
        signature: { type: 'header_equals', header: 'verif-hash', secret: '{{secrets.secret_hash}}' },
        reference: ['{{body.data.tx_ref}}', '{{body.txRef}}'],
        confirm_with_status: true
      }
    }
  },
  {
    key: 'nokash',
    category: 'payment',
    label: 'NOKASH (Mobile Money)',
    description: 'MTN Mobile Money et Orange Money Cameroun via NOKASH. Le client valide le paiement sur son téléphone ; l\'opérateur est déduit du numéro.',
    docs_url: 'https://nokash.app',
    flow: 'push',
    // No sandbox: new accounts test with their production keys in "integration mode" (amounts capped)
    base_urls: { sandbox: 'https://api.nokash.app/lapas-on-trans', live: 'https://api.nokash.app/lapas-on-trans' },
    fields: [
      { key: 'i_space_key', label: 'Clé de l\'espace intégrateur (i_space_key)', type: 'password', secret: true, required: true },
      { key: 'app_space_key', label: 'Clé de l\'application (app_space_key)', type: 'password', secret: true, required: true },
      { key: 'integration_header', label: 'En-tête X-NK-Integration', type: 'password', secret: true, help: 'Valeur reçue par e-mail pendant la phase d\'intégration (1 000 XAF max par paiement). À vider après la mise en production.' }
    ],
    connector: {
      auth: { type: 'none' },
      operations: {
        initiate: {
          method: 'POST', url: '{{base_url}}/trans/api-payin-request/407', content_type: 'json',
          headers: { 'X-NK-Integration': '{{secrets.integration_header}}' },
          body: {
            i_space_key: '{{secrets.i_space_key}}', app_space_key: '{{secrets.app_space_key}}',
            payment_type: 'CM_MOBILEMONEY', country: 'CM',
            payment_method: '{{phone_operator | map:mtn=MTN_MOMO;orange=ORANGE_MONEY}}',
            order_id: '{{reference}}', amount: '{{amount | int | string}}', callback_url: '{{callback_url}}',
            user_data: { user_phone: '{{phone}}' }
          },
          sign: {
            header: 'hmac-signature', secret: '{{secrets.i_space_key}}',
            payload: '{{reference}}:{{amount | int}}:{{phone}}:{{secrets.app_space_key}}',
            format: 't={{timestamp}},s={{signature}}'
          },
          success: { value: '{{response.status}}', in: ['REQUEST_OK'] },
          outputs: {
            provider_reference: '{{response.data.id}}',
            status: '{{response.data.status}}',
            message: 'Le client doit valider le paiement sur son téléphone',
            error: '{{response.message}}'
          }
        },
        status: {
          method: 'POST', url: '{{base_url}}/trans/611/status-request',
          headers: { 'X-NK-Integration': '{{secrets.integration_header}}' },
          query: { i_space_key: '{{secrets.i_space_key}}', transaction_id: '{{provider_reference}}' },
          outputs: { status: '{{response.data.status}}', amount: '{{response.data.amount}}', error: '{{response.data.statusReason | default:$response.message}}' }
        }
      },
      status_map: { success: ['SUCCESS'], failed: ['FAILED', 'TIMEOUT'], cancelled: ['CANCELED'] },
      webhook: {
        signature: { type: 'hmac_fields', header: 'hmac-signature', param: 's', secret: '{{secrets.i_space_key}}', fields: ['id', 'amount', 'orderId', 'status', 'phone'] },
        reference: ['{{body.orderId}}'],
        provider_reference: ['{{body.id}}'],
        status: ['{{body.status}}'],
        confirm_with_status: true
      }
    }
  },
  {
    key: 'nokash_card',
    category: 'payment',
    label: 'NOKASH (carte bancaire)',
    description: 'Paiement par carte Visa / Mastercard sur la page sécurisée NOKASH, réglé en XAF au Cameroun. Le client doit avoir une adresse e-mail.',
    docs_url: 'https://nokash.app',
    flow: 'redirect',
    base_urls: { sandbox: 'https://api.nokash.app/lapas-on-trans', live: 'https://api.nokash.app/lapas-on-trans' },
    fields: [
      { key: 'i_space_key', label: 'Clé de l\'espace intégrateur (i_space_key)', type: 'password', secret: true, required: true },
      { key: 'app_space_key', label: 'Clé de l\'application (app_space_key)', type: 'password', secret: true, required: true },
      { key: 'integration_header', label: 'En-tête X-NK-Integration', type: 'password', secret: true, help: 'Valeur reçue par e-mail pendant la phase d\'intégration (1 000 XAF max par paiement). À vider après la mise en production.' }
    ],
    connector: {
      auth: { type: 'none' },
      operations: {
        initiate: {
          method: 'POST', url: '{{base_url}}/trans/api-payin-request/407', content_type: 'json',
          headers: { 'X-NK-Integration': '{{secrets.integration_header}}' },
          body: {
            i_space_key: '{{secrets.i_space_key}}', app_space_key: '{{secrets.app_space_key}}',
            payment_type: 'CM_I_CARD', country: 'CM', payment_method: 'I_CARD',
            order_id: '{{reference}}', amount: '{{amount | int | string}}', callback_url: '{{callback_url}}',
            user_data: { user_name: '{{customer_name | alnum}}', user_email: '{{customer_email}}' }
          },
          success: { value: '{{response.status}}', in: ['REQUEST_OK'] },
          outputs: {
            provider_reference: '{{response.data.id}}',
            payment_url: '{{response.data.payment_url}}',
            status: '{{response.data.status}}',
            error: '{{response.message}}'
          }
        },
        status: {
          method: 'POST', url: '{{base_url}}/trans/611/status-request',
          headers: { 'X-NK-Integration': '{{secrets.integration_header}}' },
          query: { i_space_key: '{{secrets.i_space_key}}', transaction_id: '{{provider_reference}}' },
          outputs: { status: '{{response.data.status}}', amount: '{{response.data.amount}}', error: '{{response.data.statusReason | default:$response.message}}' }
        }
      },
      status_map: { success: ['SUCCESS'], failed: ['FAILED', 'TIMEOUT'], cancelled: ['CANCELED'] },
      webhook: {
        // Card callbacks sign the payer name instead of the phone number
        signature: { type: 'hmac_fields', header: 'hmac-signature', param: 's', secret: '{{secrets.i_space_key}}', fields: ['id', 'amount', 'orderId', 'status', 'user_name'] },
        reference: ['{{body.orderId}}'],
        provider_reference: ['{{body.id}}'],
        status: ['{{body.status}}'],
        confirm_with_status: true
      }
    }
  },
  {
    key: 'mtn_momo',
    category: 'payment',
    label: 'MTN MoMo (API directe)',
    description: 'API Collection de MTN Mobile Money (momodeveloper.mtn.com), sans intermédiaire.',
    docs_url: 'https://momodeveloper.mtn.com/api-documentation',
    flow: 'push',
    base_urls: { sandbox: 'https://sandbox.momodeveloper.mtn.com', live: 'https://proxy.momoapi.mtn.com' },
    fields: [
      ENVIRONMENT_FIELD,
      { key: 'target_environment', label: 'X-Target-Environment', type: 'text', required: true, default: 'sandbox', help: 'sandbox en test, mtncameroon en production au Cameroun.' },
      { key: 'subscription_key', label: 'Subscription key (Collection)', type: 'password', secret: true, required: true },
      { key: 'api_user', label: 'API user (UUID)', type: 'text', required: true },
      { key: 'api_key', label: 'API key', type: 'password', secret: true, required: true },
      { key: 'currency', label: 'Devise imposée', type: 'text', help: 'La sandbox MTN n\'accepte que EUR. Laisser vide en production.' }
    ],
    connector: {
      auth: {
        type: 'token',
        request: {
          method: 'POST', url: '{{base_url}}/collection/token/',
          basic: { username: '{{settings.api_user}}', password: '{{secrets.api_key}}' },
          headers: { 'Ocp-Apim-Subscription-Key': '{{secrets.subscription_key}}' }
        },
        token: '{{response.access_token}}',
        expires_in: '{{response.expires_in}}',
        header: 'Authorization',
        scheme: 'Bearer'
      },
      operations: {
        initiate: {
          method: 'POST', url: '{{base_url}}/collection/v1_0/requesttopay', content_type: 'json',
          headers: {
            'X-Reference-Id': '{{request_id}}',
            'X-Target-Environment': '{{settings.target_environment}}',
            'Ocp-Apim-Subscription-Key': '{{secrets.subscription_key}}'
          },
          body: {
            amount: '{{amount | int | string}}', currency: '{{settings.currency | default:$currency}}', externalId: '{{reference}}',
            payer: { partyIdType: 'MSISDN', partyId: '{{phone}}' },
            payerMessage: '{{description}}', payeeNote: '{{reference}}'
          },
          outputs: {
            provider_reference: '{{request_id}}',
            message: 'Le client doit valider le paiement sur son téléphone',
            error: '{{response.message}}'
          }
        },
        status: {
          method: 'GET', url: '{{base_url}}/collection/v1_0/requesttopay/{{provider_reference}}',
          headers: {
            'X-Target-Environment': '{{settings.target_environment}}',
            'Ocp-Apim-Subscription-Key': '{{secrets.subscription_key}}'
          },
          outputs: { status: '{{response.status}}', amount: '{{response.amount}}', error: '{{response.reason}}' }
        }
      },
      status_map: { success: ['SUCCESSFUL'], failed: ['FAILED', 'REJECTED', 'TIMEOUT'], cancelled: [] },
      webhook: {
        signature: { type: 'none' },
        reference: ['{{body.externalId}}'],
        provider_reference: ['{{body.referenceId}}'],
        confirm_with_status: true
      }
    }
  },
  {
    key: 'custom_payment',
    category: 'payment',
    label: 'Agrégateur personnalisé (HTTP)',
    description: 'Tout autre agrégateur doté d\'une API HTTP : décrivez ses appels (initiation, statut, webhook) dans le formulaire avancé.',
    flow: 'push',
    custom: true,
    base_urls: { sandbox: '', live: '' },
    fields: [
      ENVIRONMENT_FIELD,
      { key: 'base_url', label: 'URL de base de l\'API', type: 'url', required: true, help: 'Disponible dans les modèles sous {{base_url}}.' }
    ],
    connector: {
      auth: { type: 'bearer', token: '{{secrets.api_key}}' },
      operations: {
        initiate: {
          method: 'POST', url: '{{base_url}}/payments', content_type: 'json',
          body: {
            amount: '{{amount}}', currency: '{{currency}}', phone: '{{phone}}', reference: '{{reference}}',
            description: '{{description}}', callback_url: '{{callback_url}}'
          },
          outputs: { provider_reference: '{{response.id}}', payment_url: '{{response.payment_url}}', error: '{{response.message}}' }
        },
        status: {
          method: 'GET', url: '{{base_url}}/payments/{{provider_reference}}',
          outputs: { status: '{{response.status}}', amount: '{{response.amount}}' }
        }
      },
      status_map: { success: ['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'PAID'], failed: ['FAILED', 'REJECTED'], cancelled: ['CANCELLED', 'CANCELED', 'EXPIRED'] },
      webhook: {
        signature: { type: 'none' },
        reference: ['{{body.reference}}'],
        provider_reference: ['{{body.id}}'],
        status: ['{{body.status}}'],
        confirm_with_status: true
      }
    }
  },

  // ───────────────────────────── SMS gateways ─────────────────────────────
  {
    key: 'africas_talking',
    category: 'sms',
    label: 'Africa\'s Talking',
    description: 'Passerelle SMS panafricaine (Cameroun inclus). Un nom d\'expéditeur doit être enregistré pour chaque pays.',
    docs_url: 'https://developers.africastalking.com/docs/sms/sending',
    base_urls: { sandbox: 'https://api.sandbox.africastalking.com', live: 'https://api.africastalking.com' },
    fields: [
      ENVIRONMENT_FIELD,
      { key: 'username', label: 'Username', type: 'text', required: true, help: '"sandbox" en environnement de test.' },
      { key: 'api_key', label: 'API key', type: 'password', secret: true, required: true },
      { key: 'sender_id', label: 'Expéditeur (Sender ID)', type: 'text', help: 'Optionnel : nom ou short code enregistré.' }
    ],
    connector: {
      auth: { type: 'header', header: 'apiKey', value: '{{secrets.api_key}}' },
      operations: {
        send: {
          method: 'POST', url: '{{base_url}}/version1/messaging', content_type: 'form',
          headers: { Accept: 'application/json' },
          body: { username: '{{settings.username}}', to: '{{to_e164}}', message: '{{message}}', from: '{{sender_id}}' },
          success: { value: '{{response.SMSMessageData.Recipients[0].statusCode}}', in: ['100', '101', '102'] },
          outputs: {
            message_id: '{{response.SMSMessageData.Recipients[0].messageId}}',
            error: '{{response.SMSMessageData.Recipients[0].status | default:$response.SMSMessageData.Message}}'
          }
        }
      }
    }
  },
  {
    key: 'mboasms',
    category: 'sms',
    label: 'MboaSMS (Cameroun)',
    description: 'Passerelle SMS camerounaise (MTN, Orange, Camtel), payée en XAF. Les accents sont adaptés automatiquement par MboaSMS.',
    docs_url: 'https://mboasms.com/api-docs',
    base_urls: { sandbox: 'https://api.mboasms.com', live: 'https://api.mboasms.com' },
    fields: [
      { key: 'api_key', label: 'Clé API', type: 'password', secret: true, required: true, help: 'Espace MboaSMS → API Key (commence par mboa_).' },
      { key: 'sender_id', label: 'Expéditeur (Sender ID)', type: 'text', help: 'Nom validé par MboaSMS, 11 caractères max. Vide : expéditeur par défaut du compte.' },
      { key: 'low_credit_threshold', label: 'Alerte crédit bas (SMS)', type: 'number', help: 'Un e-mail est envoyé quand le crédit restant passe sous ce seuil. Vide : 100.' }
    ],
    connector: {
      auth: { type: 'header', header: 'X-API-Key', value: '{{secrets.api_key}}' },
      operations: {
        send: {
          // Numbers must carry the country code, otherwise MboaSMS bills an SMS it never delivers
          method: 'POST', url: '{{base_url}}/api/v1/developer/sms/send',
          body: { phoneNumbers: ['{{to_e164}}'], message: '{{message}}', senderId: '{{sender_id}}' },
          // 202 PENDING: accepted and billed, final delivery still being checked by MboaSMS
          success: { value: '{{response.results[0].status}}', in: ['ACCEPTED', 'PENDING'] },
          outputs: {
            message_id: ['{{response.results[0].messageId}}', '{{response.requestId}}'],
            remaining_credit: '{{response.remainingCredit}}',
            error: ['{{response.results[0].errorMessage}}', '{{response.errorMessage}}', '{{response.message}}', '{{response.error}}']
          }
        }
      }
    }
  },
  {
    key: 'twilio',
    category: 'sms',
    label: 'Twilio',
    description: 'SMS internationaux via Twilio.',
    docs_url: 'https://www.twilio.com/docs/sms/api/message-resource',
    base_urls: { sandbox: 'https://api.twilio.com', live: 'https://api.twilio.com' },
    fields: [
      { key: 'account_sid', label: 'Account SID', type: 'text', required: true },
      { key: 'auth_token', label: 'Auth token', type: 'password', secret: true, required: true },
      { key: 'sender_id', label: 'Numéro expéditeur (From)', type: 'text', required: true, help: 'Format international, ex. +15005550006' }
    ],
    connector: {
      auth: { type: 'basic', username: '{{settings.account_sid}}', password: '{{secrets.auth_token}}' },
      operations: {
        send: {
          method: 'POST', url: '{{base_url}}/2010-04-01/Accounts/{{settings.account_sid}}/Messages.json', content_type: 'form',
          body: { To: '{{to_e164}}', From: '{{sender_id}}', Body: '{{message}}' },
          success: { value: '{{response.sid}}', present: true },
          outputs: { message_id: '{{response.sid}}', error: '{{response.message}}' }
        }
      }
    }
  },
  {
    key: 'custom_sms',
    category: 'sms',
    label: 'Passerelle SMS personnalisée (HTTP)',
    description: 'Tout fournisseur SMS local doté d\'une API HTTP (GET ou POST) : décrivez l\'appel d\'envoi dans le formulaire avancé.',
    custom: true,
    base_urls: { sandbox: '', live: '' },
    fields: [
      { key: 'base_url', label: 'URL de base de l\'API', type: 'url', required: true },
      { key: 'sender_id', label: 'Expéditeur (Sender ID)', type: 'text' }
    ],
    connector: {
      auth: { type: 'none' },
      operations: {
        send: {
          method: 'GET', url: '{{base_url}}/sendsms',
          query: { user: '{{settings.username}}', password: '{{secrets.password}}', from: '{{sender_id}}', to: '{{to}}', text: '{{message}}' },
          outputs: { message_id: '{{response.id}}', error: '{{response.message}}' }
        }
      }
    }
  },

  // ───────────────────────────── WhatsApp (platform only) ─────────────────────────────
  {
    // Native: sent by whatsappService (template messages), not by the generic HTTP engine
    key: 'whatsapp_cloud',
    category: 'whatsapp',
    native: true,
    label: 'WhatsApp Cloud API (Meta)',
    description: 'Rappels WhatsApp via un numéro WhatsApp Business et des modèles de messages approuvés par Meta.',
    docs_url: 'https://developers.facebook.com/docs/whatsapp/cloud-api',
    base_urls: { sandbox: '', live: '' },
    fields: [
      { key: 'phone_number_id', label: 'Phone Number ID', type: 'text', required: true, help: 'App Meta → WhatsApp → Configuration de l\'API (l\'identifiant du numéro, pas le numéro).' },
      { key: 'access_token', label: 'Token d\'accès permanent', type: 'password', secret: true, required: true, help: 'Token d\'un utilisateur système (Business Manager → Utilisateurs système), pas le token temporaire de 24 h.' },
      { key: 'app_secret', label: 'Clé secrète de l\'app (App Secret)', type: 'password', secret: true, required: true, help: 'App Meta → Paramètres → Général. Vérifie que les notifications viennent bien de Meta.' },
      { key: 'verify_token', label: 'Jeton de vérification du webhook', type: 'password', secret: true, required: true, help: 'Texte libre, à saisir aussi dans Meta → WhatsApp → Configuration → Webhook.' },
      { key: 'template_vaccine_reminder', label: 'Modèle : rappel de vaccin', type: 'text', help: 'Nom du modèle approuvé, ex. vaccine_reminder. Sans lui, les rappels de vaccin ne passent pas par WhatsApp.' },
      { key: 'template_vaccine_overdue', label: 'Modèle : vaccin en retard', type: 'text', help: 'Optionnel, ex. vaccine_overdue. Vide : le modèle de rappel de vaccin est utilisé.' },
      { key: 'template_appointment_reminder', label: 'Modèle : rappel de rendez-vous', type: 'text', help: 'Ex. appointment_reminder.' },
      { key: 'template_languages', label: 'Langues des modèles', type: 'text', default: 'fr,en', help: 'Langues dans lesquelles les modèles sont approuvés ; la première sert aux autres langues.' }
    ]
  }
];

const getPreset = (key) => PRESETS.find(p => p.key === key) || null;

/** Presets as sent to the admin (everything is safe to expose: no secrets in presets). */
const listPresets = (category) => PRESETS.filter(p => !category || p.category === category);

module.exports = { PRESETS, getPreset, listPresets };
