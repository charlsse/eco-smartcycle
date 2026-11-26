export interface OtpDelivery {
  mode: 'mock' | 'sms'
  status: 'development_only' | 'requested' | 'queued' | 'submitted' | 'sent' | 'delivered'
}

export function maskedMobile(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  return digits.length >= 4 ? '•••• ' + digits.slice(-4) : 'your mobile number'
}

export function deliveryNotice(delivery?: OtpDelivery): string {
  if (delivery?.mode === 'mock') return 'Unable to send your verification code. Please try again later.'
  if (delivery?.status === 'queued' || delivery?.status === 'submitted') return 'Your verification code has been requested. Please check your messages.'
  if (delivery?.status === 'sent' || delivery?.status === 'delivered') return 'Enter the verification code sent to your mobile number.'
  return 'If your number is registered, please check your messages for a verification code.'
}
