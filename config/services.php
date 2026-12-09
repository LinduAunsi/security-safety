<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'sso' => [
        'secret' => env('SSO_SECRET'),
    ],

    // Backend portal Safety (Laravel, bukan alamat Vite). Akun baru di menu AKUN ikut didaftarkan ke sana.
    'portal' => [
        'api' => env('PORTAL_API_URL'),
    ],

    // Notifikasi Telegram saat status Temuan. Kosong = mati.
    'telegram' => [
        'token' => env('TELEGRAM_BOT_TOKEN'),
        'chat' => env('TELEGRAM_CHAT_ID'),
    ],

];
