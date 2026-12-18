<?php

declare(strict_types=1);

// settingsの初期値（docs/03_database.mdの3.19）
return [
    'unlock.mode' => 'all_after_one',
    'unlock.exempt_roles' => ['admin'],
    'unlock.alumni_counts' => true,
    'review.edit_hours' => 24,
    'ai.daily_limit_per_project' => 3,
    'ai.model' => 'claude-sonnet-5-5',
    // 付箋の写真の読み取り（docs/07_ai.mdの10章）
    'pin_insight.model' => 'claude-haiku-5-5',
    'pin_insight.per_run' => 5,
    'pin_insight.image_max_px' => 1024,
    'pin_insight.known_screens' => 30,
    'tracking.retention_days' => 180,
    'reminder.days_since_update' => 14,
    'reminder.interval_days' => 30,
    'project.dormant_days' => 90,
    'mcp.per_minute' => 30,
    // 付箋ごとにAIと直す会話の記録（docs/07_ai.mdの9.8）
    'mcp.chat_message_max' => 20000,
    'mcp.chat_messages_max' => 300,
    'mcp.chat_turn_messages_max' => 10,
    'mcp.chat_prompt_max' => 1500,
    // レビュアーの推薦（docs/10_analytics.md の5章）
    'recommend.weight_tech' => 0.5,
    'recommend.weight_few_reviews' => 0.3,
    'recommend.weight_recency' => 0.2,
    'recommend.half_life_days' => 14,
    'metrics.update_window_days' => 30,
    'metrics.month_days' => 30,
    'metrics.unlock_min_days' => 14,
    'metrics.period_days' => 30,
    'metrics.zero_review_days' => 14,
    'survival.inactive_days' => 30,
    'metrics.small_sample_projects' => 20,
];
