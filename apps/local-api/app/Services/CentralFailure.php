<?php

namespace App\Services;

class CentralFailure extends \RuntimeException
{
    public function __construct(public readonly string $reason, public readonly bool $retryable, public readonly int $httpStatus = 503, public readonly ?int $retryAfter = null)
    {
        parent::__construct($reason);
    }
}
