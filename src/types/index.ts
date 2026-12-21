export interface Account {
  id: string
  accountNumber: string
  accountType: 'savings' | 'current' | 'fixed'
  balance: number
  isActive: boolean
  createdAt: string
}

export interface ApiResponse<T> {
  success: boolean
  data?: T
  message?: string
}