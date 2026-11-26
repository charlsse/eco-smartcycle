<?php

namespace App\Exceptions;

use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

class MobileAlreadyRegistered extends ConflictHttpException
{
    public function __construct()
    {
        parent::__construct('This mobile number is already registered. Please sign in.');
    }
}
