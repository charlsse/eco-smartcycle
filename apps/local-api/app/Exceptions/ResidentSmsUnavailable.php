<?php

namespace App\Exceptions;

use Symfony\Component\HttpKernel\Exception\HttpException;

/** Fixed public message; never expose provider exceptions or recipient details. */
class ResidentSmsUnavailable extends HttpException
{
    public function __construct(public readonly ?string $requestId = null)
    {
        parent::__construct(503, 'Unable to send your verification code. Please try again later.');
    }
}
