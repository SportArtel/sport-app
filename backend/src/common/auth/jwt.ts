export interface JwtPayload {
  sub: number        // user id
  role: string
  deletedAt: string | null
  bannedAt: string | null
  iat?: number
  exp?: number
  jti?: string
}
