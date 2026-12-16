<?php

declare(strict_types=1);

// settings の初期値（docs/03_database.md の3.19）
return [
    'unlock.mode' => 'all_after_one',
    'unlock.exempt_roles' => ['admin'],
    'unlock.alumni_counts' => true,
    'review.min_one_fix_chars' => 20,
    'review.edit_hours' => 24,
    'ai.daily_limit_per_project' => 3,
    'ai.model' => 'claude-sonnet-5-5',
    'tracking.retention_days' => 180,
    'reminder.days_since_update' => 30,
    'mcp.per_minute' => 30,
];
