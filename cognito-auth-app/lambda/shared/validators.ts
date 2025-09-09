import { z } from 'zod';
import { AuthRequest } from '../../lib/utils/types';

// Validation schemas
export const LongTokenRequestSchema = z.object({
  grant_type: z.enum(['client_credentials', 'assertion']),
  client_id: z.string().min(1).max(256),
  client_secret: z.string().min(1).max(256).optional(),
  otp_code: z.string().min(6).max(6).optional(),
  assertion_type: z.string().optional(),
  assertion: z.string().optional(),
  ttl_seconds: z.number().min(3600).max(7776000).optional(),
}).refine(
  (data) => {
    // Validate based on grant type
    if (data.grant_type === 'client_credentials') {
      return data.client_secret || data.otp_code;
    }
    if (data.grant_type === 'assertion') {
      return data.assertion_type && data.assertion;
    }
    return false;
  },
  {
    message: 'Invalid grant type or missing required fields',
  }
);

export const ShortTokenRequestSchema = z.object({
  scopes: z.array(z.string()).optional(),
});

export const RevokeTokenParamsSchema = z.object({
  tokenId: z.string().regex(/^[lst]tk_[a-zA-Z0-9]{32}$/),
});

// Validation functions
export function validateLongTokenRequest(data: unknown): AuthRequest {
  try {
    return LongTokenRequestSchema.parse(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new ValidationError('Invalid request', error.errors);
    }
    throw error;
  }
}

export function validateShortTokenRequest(data: unknown): { scopes?: string[] } {
  try {
    return ShortTokenRequestSchema.parse(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new ValidationError('Invalid request', error.errors);
    }
    throw error;
  }
}

export function validateRevokeTokenParams(params: unknown): { tokenId: string } {
  try {
    return RevokeTokenParamsSchema.parse(params);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new ValidationError('Invalid token ID', error.errors);
    }
    throw error;
  }
}

// Custom error class
export class ValidationError extends Error {
  public errors: z.ZodIssue[];

  constructor(message: string, errors: z.ZodIssue[]) {
    super(message);
    this.name = 'ValidationError';
    this.errors = errors;
  }

  toJSON() {
    return {
      code: 'validation_error',
      message: this.message,
      errors: this.errors.map(err => ({
        field: err.path.join('.'),
        message: err.message,
      })),
    };
  }
}

// Helper functions
export function isValidClientId(clientId: string): boolean {
  return /^[a-zA-Z0-9_-]{1,256}$/.test(clientId);
}

export function isValidTokenId(tokenId: string): boolean {
  return /^[lst]tk_[a-zA-Z0-9]{32}$/.test(tokenId);
}

export function sanitizeInput(input: string): string {
  // Remove any potentially dangerous characters
  return input.replace(/[^\w\s-._@]/g, '');
}