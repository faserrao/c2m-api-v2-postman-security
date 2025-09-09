# Security Implementation Guide - C2M API V2

## Overview

This guide provides step-by-step instructions for implementing security recommendations identified in the C2M API V2 security analysis. Each section includes code examples, testing procedures, and validation steps.

## Implementation Priority

### Phase 1: Critical Security Fixes (Week 1-2)

1. [Payment Tokenization](#1-payment-tokenization)
2. [JWT Security Hardening](#2-jwt-security-hardening)
3. [Input Validation Framework](#3-input-validation-framework)
4. [Rate Limiting](#4-rate-limiting)

### Phase 2: Enhanced Security (Week 3-4)

5. [Security Headers](#5-security-headers)
6. [Audit Logging](#6-audit-logging)
7. [SSRF Prevention](#7-ssrf-prevention)
8. [Error Handling](#8-error-handling)

### Phase 3: Advanced Security (Month 2)

9. [Fraud Detection](#9-fraud-detection)
10. [Security Monitoring](#10-security-monitoring)

## Phase 1: Critical Security Fixes

### 1. Payment Tokenization

**Goal**: Replace raw payment data handling with secure tokenization

#### Step 1: Install Payment Provider SDK

```bash
npm install stripe @stripe/stripe-js
# or
npm install square braintree-web
```

#### Step 2: Update API Schema

```yaml
# openapi/payment-tokens.yaml
components:
  schemas:
    TokenizedPayment:
      type: object
      required: [paymentMethod]
      properties:
        paymentMethod:
          oneOf:
            - $ref: '#/components/schemas/CardToken'
            - $ref: '#/components/schemas/ACHToken'
            - $ref: '#/components/schemas/WalletToken'
    
    CardToken:
      type: object
      required: [type, token]
      properties:
        type:
          type: string
          enum: [card_token]
        token:
          type: string
          pattern: '^tok_[a-zA-Z0-9]{24}$'
        metadata:
          type: object
          properties:
            last4:
              type: string
              pattern: '^\d{4}$'
            brand:
              type: string
              enum: [visa, mastercard, discover, amex]
            exp_month:
              type: integer
              minimum: 1
              maximum: 12
            exp_year:
              type: integer
```

#### Step 3: Implement Server-Side Token Handler

```javascript
// src/payments/tokenHandler.js
const Stripe = require('stripe');
const { PaymentError } = require('../errors');

class TokenizedPaymentHandler {
  constructor(config) {
    this.stripe = new Stripe(config.stripeSecretKey);
    this.logger = config.logger;
  }
  
  async processTokenizedPayment(jobId, tokenizedPayment, amount) {
    // Validate token format
    if (!this.isValidToken(tokenizedPayment.token)) {
      throw new PaymentError('Invalid payment token format');
    }
    
    try {
      // Create payment intent with token
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(amount * 100), // Convert to cents
        currency: 'usd',
        payment_method: tokenizedPayment.token,
        confirm: true,
        metadata: {
          jobId: jobId,
          type: tokenizedPayment.type
        }
      });
      
      // Log success (no sensitive data)
      this.logger.info('Payment processed', {
        jobId: jobId,
        paymentIntentId: paymentIntent.id,
        status: paymentIntent.status,
        amount: paymentIntent.amount
      });
      
      return {
        transactionId: paymentIntent.id,
        status: paymentIntent.status,
        amount: paymentIntent.amount / 100
      };
      
    } catch (error) {
      // Log failure (no sensitive data)
      this.logger.error('Payment failed', {
        jobId: jobId,
        errorCode: error.code,
        errorType: error.type
      });
      
      throw new PaymentError('Payment processing failed', {
        code: error.code,
        decline_code: error.decline_code
      });
    }
  }
  
  isValidToken(token) {
    // Validate token format for your payment provider
    return /^tok_[a-zA-Z0-9]{24}$/.test(token) || 
           /^pm_[a-zA-Z0-9]{24}$/.test(token);
  }
}

module.exports = TokenizedPaymentHandler;
```

#### Step 4: Update Endpoints

```javascript
// src/routes/jobs.js
const TokenizedPaymentHandler = require('../payments/tokenHandler');

router.post('/jobs/single-doc-job-template', 
  authenticate,
  validateRequest(schemas.singleDocJobTemplate),
  async (req, res) => {
    const { jobTemplate, paymentDetails, tags } = req.body;
    
    // Reject raw card data
    if (paymentDetails.creditCard?.cardNumber) {
      return res.status(400).json({
        code: 'invalid_payment_method',
        message: 'Raw card data not accepted. Please use tokenized payments.'
      });
    }
    
    // Process with tokenized payment
    const paymentHandler = new TokenizedPaymentHandler(config);
    const paymentResult = await paymentHandler.processTokenizedPayment(
      jobId,
      paymentDetails,
      calculateJobCost(jobTemplate)
    );
    
    // Continue with job processing...
  }
);
```

### 2. JWT Security Hardening

#### Step 1: Switch to RS256

```javascript
// src/auth/jwtManager.js
const jwt = require('jsonwebtoken');
const fs = require('fs');
const crypto = require('crypto');

class SecureJWTManager {
  constructor() {
    // Load RSA keys
    this.privateKey = fs.readFileSync(process.env.JWT_PRIVATE_KEY_PATH);
    this.publicKey = fs.readFileSync(process.env.JWT_PUBLIC_KEY_PATH);
    
    // Initialize revocation store
    this.revocationStore = new RedisStore({
      url: process.env.REDIS_URL,
      keyPrefix: 'revoked_jwt:'
    });
  }
  
  async generateToken(payload, options = {}) {
    const jti = crypto.randomBytes(16).toString('hex');
    const now = Math.floor(Date.now() / 1000);
    
    const token = jwt.sign({
      ...payload,
      iat: now,
      jti: jti,
      iss: 'c2m-api-v2',
      aud: 'c2m-api-clients'
    }, this.privateKey, {
      algorithm: 'RS256',
      expiresIn: options.expiresIn || '15m',
      notBefore: 0
    });
    
    // Store token metadata for tracking
    await this.storeTokenMetadata(jti, payload.sub, options.expiresIn);
    
    return { token, jti };
  }
  
  async verifyToken(token) {
    try {
      // Decode without verification first to check revocation
      const decoded = jwt.decode(token);
      
      // Check if token is revoked
      if (await this.isRevoked(decoded.jti)) {
        throw new Error('Token has been revoked');
      }
      
      // Now verify signature and claims
      const verified = jwt.verify(token, this.publicKey, {
        algorithms: ['RS256'],
        issuer: 'c2m-api-v2',
        audience: 'c2m-api-clients',
        clockTolerance: 30 // 30 seconds
      });
      
      return verified;
      
    } catch (error) {
      throw new AuthError('Invalid token', { reason: error.message });
    }
  }
  
  async revokeToken(jti) {
    // Add to revocation list with TTL
    const ttl = 90 * 24 * 60 * 60; // 90 days
    await this.revocationStore.set(jti, Date.now(), ttl);
  }
  
  async isRevoked(jti) {
    return await this.revocationStore.exists(jti);
  }
}
```

#### Step 2: Generate RSA Keys

```bash
# Generate private key
openssl genpkey -algorithm RSA -out private_key.pem -pkeyopt rsa_keygen_bits:2048

# Extract public key
openssl rsa -pubout -in private_key.pem -out public_key.pem

# Secure keys
chmod 600 private_key.pem
chmod 644 public_key.pem
```

### 3. Input Validation Framework

#### Step 1: Create Validation Schemas

```javascript
// src/validation/schemas.js
const Joi = require('joi');

const schemas = {
  // Address validation
  address: Joi.object({
    firstName: Joi.string().max(50).required(),
    lastName: Joi.string().max(50).required(),
    address1: Joi.string().max(100).required(),
    address2: Joi.string().max(100).allow('').optional(),
    city: Joi.string().max(50).required(),
    state: Joi.string().length(2).uppercase().required(),
    zip: Joi.string().pattern(/^\d{5}(-\d{4})?$/).required(),
    country: Joi.string().length(2).uppercase().default('US')
  }),
  
  // Document source validation with SSRF prevention
  documentSource: Joi.alternatives().try(
    // External URL
    Joi.object({
      externalUrl: Joi.string()
        .uri({ scheme: ['https'] })
        .custom((value, helpers) => {
          // Prevent SSRF
          const url = new URL(value);
          const forbidden = [
            'localhost', '127.0.0.1', '0.0.0.0',
            '169.254.169.254', // AWS metadata
            '10.', '172.16.', '192.168.' // Private IPs
          ];
          
          if (forbidden.some(f => url.hostname.includes(f))) {
            return helpers.error('url.forbidden');
          }
          
          return value;
        })
        .required()
    }),
    
    // S3 location
    Joi.object({
      s3Bucket: Joi.string()
        .pattern(/^[a-z0-9]([a-z0-9\-]*[a-z0-9])?$/)
        .required(),
      s3Key: Joi.string()
        .max(1024)
        .required()
    }),
    
    // Document ID reference
    Joi.object({
      documentId: Joi.number()
        .integer()
        .positive()
        .required()
    })
  ),
  
  // Payment validation (tokenized only)
  paymentDetails: Joi.alternatives().try(
    // Card token
    Joi.object({
      type: Joi.string().valid('card_token').required(),
      token: Joi.string().pattern(/^tok_[a-zA-Z0-9]{24}$/).required(),
      metadata: Joi.object({
        last4: Joi.string().pattern(/^\d{4}$/).required(),
        brand: Joi.string().valid('visa', 'mastercard', 'discover', 'amex').required()
      }).optional()
    }),
    
    // ACH token
    Joi.object({
      type: Joi.string().valid('ach_token').required(),
      token: Joi.string().pattern(/^ach_[a-zA-Z0-9]{24}$/).required()
    }),
    
    // Invoice
    Joi.object({
      type: Joi.string().valid('invoice').required(),
      invoiceNumber: Joi.string().max(50).required(),
      amountDue: Joi.number().positive().required()
    })
  ),
  
  // Complete job validation
  singleDocJobTemplate: Joi.object({
    jobTemplate: Joi.string()
      .valid('standard', 'premium', 'bulk')
      .required(),
    paymentDetails: Joi.ref('#paymentDetails').required(),
    tags: Joi.array()
      .items(Joi.string().max(50))
      .max(10)
      .optional()
  })
};

module.exports = schemas;
```

#### Step 2: Create Validation Middleware

```javascript
// src/middleware/validation.js
function validateRequest(schema) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
      convert: true
    });
    
    if (error) {
      const errors = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
        type: detail.type
      }));
      
      return res.status(400).json({
        code: 'validation_error',
        message: 'Invalid request data',
        errors: errors
      });
    }
    
    // Replace request body with validated/sanitized data
    req.body = value;
    next();
  };
}

module.exports = { validateRequest };
```

### 4. Rate Limiting

#### Step 1: Install Dependencies

```bash
npm install express-rate-limit redis rate-limit-redis
```

#### Step 2: Configure Rate Limiters

```javascript
// src/middleware/rateLimiting.js
const rateLimit = require('express-rate-limit');
const RedisStore = require('rate-limit-redis');
const Redis = require('ioredis');

const redisClient = new Redis(process.env.REDIS_URL);

// Different limits for different endpoints
const rateLimiters = {
  // Strict limit for auth endpoints
  auth: rateLimit({
    store: new RedisStore({
      client: redisClient,
      prefix: 'rl:auth:'
    }),
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // 5 requests per window
    message: {
      code: 'rate_limited',
      message: 'Too many authentication attempts, please try again later'
    },
    standardHeaders: true,
    legacyHeaders: false
  }),
  
  // Standard API limit
  api: rateLimit({
    store: new RedisStore({
      client: redisClient,
      prefix: 'rl:api:'
    }),
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 60, // 60 requests per minute
    message: {
      code: 'rate_limited',
      message: 'Too many requests, please slow down'
    }
  }),
  
  // Strict limit for job creation
  jobCreation: rateLimit({
    store: new RedisStore({
      client: redisClient,
      prefix: 'rl:jobs:'
    }),
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 10, // 10 jobs per minute
    skipSuccessfulRequests: false,
    keyGenerator: (req) => {
      // Rate limit by authenticated user
      return req.user?.id || req.ip;
    }
  })
};

module.exports = rateLimiters;
```

#### Step 3: Apply Rate Limiting

```javascript
// src/routes/index.js
const rateLimiters = require('../middleware/rateLimiting');

// Auth endpoints
app.post('/auth/tokens/long', rateLimiters.auth, authController.issueLongToken);
app.post('/auth/tokens/short', rateLimiters.auth, authController.issueShortToken);

// Job endpoints
app.post('/jobs/*', authenticate, rateLimiters.jobCreation, jobController.create);

// All other API endpoints
app.use('/api/*', rateLimiters.api);
```

## Phase 2: Enhanced Security

### 5. Security Headers

```javascript
// src/middleware/securityHeaders.js
const helmet = require('helmet');

const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"]
    }
  },
  crossOriginEmbedderPolicy: true,
  crossOriginOpenerPolicy: true,
  crossOriginResourcePolicy: { policy: "cross-origin" },
  dnsPrefetchControl: true,
  frameguard: { action: 'deny' },
  hidePoweredBy: true,
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  },
  ieNoOpen: true,
  noSniff: true,
  originAgentCluster: true,
  permittedCrossDomainPolicies: false,
  referrerPolicy: { policy: "no-referrer" },
  xssFilter: true
});

// Custom headers
const customHeaders = (req, res, next) => {
  res.set({
    'X-Request-ID': req.id || crypto.randomBytes(16).toString('hex'),
    'X-API-Version': '2.0.0',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private'
  });
  next();
};

module.exports = { securityHeaders, customHeaders };
```

### 6. Audit Logging

```javascript
// src/logging/auditLogger.js
const winston = require('winston');
const crypto = require('crypto');

class AuditLogger {
  constructor(config) {
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      ),
      transports: [
        // Write to secure audit file
        new winston.transports.File({
          filename: config.auditLogPath,
          maxsize: 100 * 1024 * 1024, // 100MB
          maxFiles: 30,
          tailable: true
        }),
        
        // Send to SIEM if configured
        ...(config.siemEndpoint ? [
          new winston.transports.Http({
            host: config.siemHost,
            port: config.siemPort,
            path: config.siemPath,
            ssl: true
          })
        ] : [])
      ]
    });
    
    this.hashSecret = config.hashSecret;
  }
  
  logAuthEvent(event) {
    this.logger.info('AUTH_EVENT', {
      eventType: event.type,
      timestamp: new Date().toISOString(),
      userId: event.userId,
      clientId: event.clientId,
      ipAddress: this.hashIP(event.ipAddress),
      userAgent: event.userAgent,
      result: event.result,
      reason: event.reason,
      sessionId: event.sessionId
    });
  }
  
  logPaymentEvent(event) {
    this.logger.info('PAYMENT_EVENT', {
      eventType: event.type,
      timestamp: new Date().toISOString(),
      jobId: event.jobId,
      userId: event.userId,
      amount: event.amount,
      currency: event.currency,
      paymentMethod: event.paymentMethod,
      result: event.result,
      transactionId: event.transactionId
    });
  }
  
  logSecurityEvent(event) {
    this.logger.warn('SECURITY_EVENT', {
      eventType: event.type,
      timestamp: new Date().toISOString(),
      severity: event.severity,
      userId: event.userId,
      ipAddress: this.hashIP(event.ipAddress),
      details: event.details,
      action: event.action
    });
  }
  
  hashIP(ip) {
    // Hash IP for privacy compliance
    return crypto
      .createHmac('sha256', this.hashSecret)
      .update(ip)
      .digest('hex')
      .substring(0, 16);
  }
}

module.exports = AuditLogger;
```

### 7. SSRF Prevention

```javascript
// src/security/urlValidator.js
const dns = require('dns').promises;
const ipaddr = require('ipaddr.js');
const axios = require('axios');

class URLValidator {
  constructor(config) {
    this.allowedDomains = config.allowedDomains || [];
    this.blockedDomains = config.blockedDomains || [];
    this.timeout = config.timeout || 5000;
  }
  
  async validateURL(url) {
    const urlObj = new URL(url);
    
    // 1. Protocol check
    if (urlObj.protocol !== 'https:') {
      throw new Error('Only HTTPS URLs are allowed');
    }
    
    // 2. Domain allowlist/blocklist
    if (!this.isDomainAllowed(urlObj.hostname)) {
      throw new Error('Domain not allowed');
    }
    
    // 3. Resolve and check IP
    const ips = await this.resolveIPs(urlObj.hostname);
    for (const ip of ips) {
      if (!this.isIPAllowed(ip)) {
        throw new Error('Resolved IP not allowed');
      }
    }
    
    // 4. Test with HEAD request
    await this.testURL(url);
    
    return true;
  }
  
  isDomainAllowed(hostname) {
    // Check blocklist first
    if (this.blockedDomains.some(blocked => 
      hostname === blocked || hostname.endsWith(`.${blocked}`)
    )) {
      return false;
    }
    
    // Check allowlist if configured
    if (this.allowedDomains.length > 0) {
      return this.allowedDomains.some(allowed =>
        hostname === allowed || hostname.endsWith(`.${allowed}`)
      );
    }
    
    return true;
  }
  
  async resolveIPs(hostname) {
    try {
      const addresses = await dns.resolve4(hostname);
      return addresses;
    } catch (error) {
      throw new Error(`Failed to resolve hostname: ${error.message}`);
    }
  }
  
  isIPAllowed(ip) {
    const addr = ipaddr.process(ip);
    
    // Block private/local ranges
    const forbidden = [
      { range: '127.0.0.0/8', name: 'localhost' },
      { range: '10.0.0.0/8', name: 'private' },
      { range: '172.16.0.0/12', name: 'private' },
      { range: '192.168.0.0/16', name: 'private' },
      { range: '169.254.0.0/16', name: 'link-local' },
      { range: '0.0.0.0/8', name: 'reserved' }
    ];
    
    for (const block of forbidden) {
      const [rangeAddr, prefixLength] = block.range.split('/');
      const range = ipaddr.IPv4.parse(rangeAddr);
      
      if (addr.match(range, parseInt(prefixLength))) {
        return false;
      }
    }
    
    return true;
  }
  
  async testURL(url) {
    try {
      const response = await axios.head(url, {
        timeout: this.timeout,
        maxRedirects: 2,
        validateStatus: (status) => status < 400
      });
      
      // Validate content type
      const contentType = response.headers['content-type'];
      const allowedTypes = [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats',
        'image/png',
        'image/jpeg'
      ];
      
      if (!allowedTypes.some(type => contentType.includes(type))) {
        throw new Error('Invalid content type');
      }
      
    } catch (error) {
      throw new Error(`URL validation failed: ${error.message}`);
    }
  }
}

module.exports = URLValidator;
```

### 8. Error Handling

```javascript
// src/middleware/errorHandler.js
const { v4: uuidv4 } = require('uuid');

class ErrorHandler {
  constructor(logger, environment) {
    this.logger = logger;
    this.isDevelopment = environment === 'development';
  }
  
  handle(err, req, res, next) {
    const errorId = uuidv4();
    
    // Log full error details
    this.logger.error('API Error', {
      errorId: errorId,
      error: {
        name: err.name,
        message: err.message,
        stack: err.stack,
        code: err.code
      },
      request: {
        method: req.method,
        url: req.originalUrl,
        headers: this.sanitizeHeaders(req.headers),
        user: req.user?.id
      }
    });
    
    // Determine status code
    const statusCode = err.statusCode || 500;
    
    // Build safe error response
    const errorResponse = {
      error: {
        id: errorId,
        code: this.getErrorCode(err),
        message: this.getErrorMessage(err, statusCode)
      }
    };
    
    // Add details in development only
    if (this.isDevelopment && statusCode >= 500) {
      errorResponse.error.details = {
        stack: err.stack,
        originalError: err.message
      };
    }
    
    res.status(statusCode).json(errorResponse);
  }
  
  getErrorCode(err) {
    // Map to standard error codes
    const errorCodes = {
      ValidationError: 'validation_error',
      AuthenticationError: 'authentication_error',
      PaymentError: 'payment_error',
      RateLimitError: 'rate_limit_exceeded',
      NotFoundError: 'resource_not_found'
    };
    
    return errorCodes[err.constructor.name] || 'internal_error';
  }
  
  getErrorMessage(err, statusCode) {
    // Return safe messages for production
    if (!this.isDevelopment && statusCode >= 500) {
      return 'An internal error occurred. Please try again later.';
    }
    
    // Sanitize error messages
    const sensitivePatterns = [
      /key['\"]?\s*[:=]\s*['\"]?[\w\-]+/gi,
      /token['\"]?\s*[:=]\s*['\"]?[\w\-]+/gi,
      /password['\"]?\s*[:=]\s*['\"]?[\w\-]+/gi
    ];
    
    let message = err.message;
    for (const pattern of sensitivePatterns) {
      message = message.replace(pattern, '[REDACTED]');
    }
    
    return message;
  }
  
  sanitizeHeaders(headers) {
    const sanitized = { ...headers };
    const sensitive = ['authorization', 'cookie', 'x-api-key'];
    
    for (const header of sensitive) {
      if (sanitized[header]) {
        sanitized[header] = '[REDACTED]';
      }
    }
    
    return sanitized;
  }
}

module.exports = ErrorHandler;
```

## Phase 3: Advanced Security

### 9. Fraud Detection

```javascript
// src/security/fraudDetection.js
const ml = require('ml-fraud-detection'); // Hypothetical ML library

class FraudDetectionEngine {
  constructor(config) {
    this.rules = new RuleEngine();
    this.mlModel = new ml.FraudModel(config.modelPath);
    this.cache = new Map();
  }
  
  async analyzeTransaction(transaction) {
    const signals = await this.extractSignals(transaction);
    
    // Rule-based analysis
    const ruleScore = await this.rules.evaluate(signals);
    
    // ML-based analysis
    const mlScore = await this.mlModel.predict(signals);
    
    // Combine scores
    const finalScore = (ruleScore * 0.4) + (mlScore * 0.6);
    
    const result = {
      score: finalScore,
      risk: this.getRiskLevel(finalScore),
      reasons: this.getReasons(signals, ruleScore, mlScore),
      action: this.determineAction(finalScore)
    };
    
    // Cache result for pattern analysis
    this.cacheResult(transaction.userId, result);
    
    return result;
  }
  
  async extractSignals(transaction) {
    return {
      // Transaction attributes
      amount: transaction.amount,
      currency: transaction.currency,
      paymentMethod: transaction.paymentMethod.type,
      
      // User behavior
      accountAge: await this.getAccountAge(transaction.userId),
      transactionCount: await this.getTransactionCount(transaction.userId),
      averageAmount: await this.getAverageAmount(transaction.userId),
      failureRate: await this.getFailureRate(transaction.userId),
      
      // Velocity checks
      recentTransactions: await this.getRecentTransactionCount(transaction.userId, '1h'),
      uniqueRecipients: await this.getUniqueRecipients(transaction.userId, '24h'),
      
      // Device/location
      deviceFingerprint: transaction.deviceId,
      ipCountry: transaction.geoLocation?.country,
      vpnDetected: transaction.vpnDetected || false,
      
      // Time-based
      hourOfDay: new Date().getHours(),
      dayOfWeek: new Date().getDay(),
      isWeekend: [0, 6].includes(new Date().getDay())
    };
  }
  
  getRiskLevel(score) {
    if (score < 0.3) return 'LOW';
    if (score < 0.7) return 'MEDIUM';
    return 'HIGH';
  }
  
  determineAction(score) {
    if (score < 0.3) return 'APPROVE';
    if (score < 0.7) return 'REVIEW';
    return 'BLOCK';
  }
}

// Rule engine for fraud detection
class RuleEngine {
  constructor() {
    this.rules = [
      {
        name: 'high_amount',
        condition: (s) => s.amount > 1000,
        score: 0.3
      },
      {
        name: 'new_account_high_amount',
        condition: (s) => s.accountAge < 30 && s.amount > 500,
        score: 0.5
      },
      {
        name: 'velocity_spike',
        condition: (s) => s.recentTransactions > 5,
        score: 0.4
      },
      {
        name: 'vpn_usage',
        condition: (s) => s.vpnDetected,
        score: 0.2
      },
      {
        name: 'unusual_time',
        condition: (s) => s.hourOfDay >= 0 && s.hourOfDay < 6,
        score: 0.2
      }
    ];
  }
  
  async evaluate(signals) {
    let totalScore = 0;
    let matchedRules = [];
    
    for (const rule of this.rules) {
      if (rule.condition(signals)) {
        totalScore += rule.score;
        matchedRules.push(rule.name);
      }
    }
    
    // Normalize to 0-1 range
    return Math.min(totalScore, 1);
  }
}

module.exports = FraudDetectionEngine;
```

### 10. Security Monitoring

```javascript
// src/monitoring/securityMonitor.js
const EventEmitter = require('events');

class SecurityMonitor extends EventEmitter {
  constructor(config) {
    super();
    this.thresholds = config.thresholds;
    this.alerting = config.alerting;
    this.metrics = new Map();
  }
  
  // Track security events
  trackEvent(eventType, metadata) {
    const key = `${eventType}:${metadata.userId || 'system'}`;
    const current = this.metrics.get(key) || { count: 0, timestamps: [] };
    
    current.count++;
    current.timestamps.push(Date.now());
    
    // Keep only recent timestamps (last hour)
    const oneHourAgo = Date.now() - (60 * 60 * 1000);
    current.timestamps = current.timestamps.filter(ts => ts > oneHourAgo);
    
    this.metrics.set(key, current);
    
    // Check thresholds
    this.checkThresholds(eventType, metadata, current);
  }
  
  checkThresholds(eventType, metadata, metrics) {
    const threshold = this.thresholds[eventType];
    if (!threshold) return;
    
    // Check rate thresholds
    if (metrics.count > threshold.maxCount) {
      this.emit('threshold_exceeded', {
        type: eventType,
        userId: metadata.userId,
        count: metrics.count,
        threshold: threshold.maxCount,
        severity: threshold.severity || 'medium'
      });
    }
    
    // Check velocity
    const recentCount = metrics.timestamps.filter(
      ts => ts > Date.now() - (threshold.window || 300000) // 5 min default
    ).length;
    
    if (recentCount > threshold.maxRate) {
      this.emit('rate_exceeded', {
        type: eventType,
        userId: metadata.userId,
        rate: recentCount,
        threshold: threshold.maxRate,
        severity: 'high'
      });
    }
  }
  
  // Security event patterns to monitor
  static get EVENTS() {
    return {
      AUTH_FAILURE: 'auth_failure',
      INVALID_TOKEN: 'invalid_token',
      RATE_LIMIT: 'rate_limit',
      VALIDATION_ERROR: 'validation_error',
      PAYMENT_FAILURE: 'payment_failure',
      SUSPICIOUS_URL: 'suspicious_url',
      LARGE_BATCH: 'large_batch'
    };
  }
}

// Alert dispatcher
class AlertDispatcher {
  constructor(config) {
    this.channels = config.channels;
  }
  
  async dispatch(alert) {
    const promises = [];
    
    // Email alerts
    if (this.channels.email && alert.severity !== 'low') {
      promises.push(this.sendEmail(alert));
    }
    
    // Slack alerts
    if (this.channels.slack) {
      promises.push(this.sendSlack(alert));
    }
    
    // PagerDuty for critical
    if (this.channels.pagerduty && alert.severity === 'critical') {
      promises.push(this.sendPagerDuty(alert));
    }
    
    await Promise.allSettled(promises);
  }
  
  async sendEmail(alert) {
    // Implementation for email alerts
  }
  
  async sendSlack(alert) {
    // Implementation for Slack alerts
  }
  
  async sendPagerDuty(alert) {
    // Implementation for PagerDuty alerts
  }
}

module.exports = { SecurityMonitor, AlertDispatcher };
```

## Testing the Implementation

### Security Test Suite

```javascript
// tests/security/security.test.js
const request = require('supertest');
const app = require('../../src/app');

describe('Security Implementation Tests', () => {
  describe('Payment Security', () => {
    test('should reject raw credit card data', async () => {
      const response = await request(app)
        .post('/jobs/single-doc-job-template')
        .set('Authorization', 'Bearer valid_token')
        .send({
          jobTemplate: 'standard',
          paymentDetails: {
            creditCard: {
              cardNumber: '4111111111111111',
              expirationDate: { month: 12, year: 2025 },
              cvv: 123
            }
          }
        });
      
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('invalid_payment_method');
    });
    
    test('should accept tokenized payment', async () => {
      const response = await request(app)
        .post('/jobs/single-doc-job-template')
        .set('Authorization', 'Bearer valid_token')
        .send({
          jobTemplate: 'standard',
          paymentDetails: {
            type: 'card_token',
            token: 'tok_test_valid_token_12345',
            metadata: {
              last4: '4242',
              brand: 'visa'
            }
          }
        });
      
      expect(response.status).toBe(200);
    });
  });
  
  describe('SSRF Prevention', () => {
    test('should block internal IPs', async () => {
      const internalUrls = [
        'https://127.0.0.1/document.pdf',
        'https://localhost/document.pdf',
        'https://169.254.169.254/latest/meta-data',
        'https://192.168.1.1/document.pdf'
      ];
      
      for (const url of internalUrls) {
        const response = await request(app)
          .post('/jobs/single-doc-job-template')
          .set('Authorization', 'Bearer valid_token')
          .send({
            jobTemplate: 'standard',
            documentSourceIdentifier: { externalUrl: url },
            paymentDetails: { /* valid payment */ }
          });
        
        expect(response.status).toBe(400);
        expect(response.body.errors[0].field).toBe('documentSourceIdentifier.externalUrl');
      }
    });
  });
  
  describe('Rate Limiting', () => {
    test('should enforce auth rate limits', async () => {
      // Make 6 requests (limit is 5)
      for (let i = 0; i < 6; i++) {
        const response = await request(app)
          .post('/auth/tokens/long')
          .send({
            grant_type: 'client_credentials',
            client_id: 'test_client',
            client_secret: 'wrong_secret'
          });
        
        if (i < 5) {
          expect(response.status).toBe(401);
        } else {
          expect(response.status).toBe(429);
          expect(response.body.code).toBe('rate_limited');
        }
      }
    });
  });
});
```

## Deployment Checklist

### Pre-deployment

- [ ] All security tests passing
- [ ] Security headers configured
- [ ] Rate limiting tested under load
- [ ] JWT keys securely stored
- [ ] Payment tokenization verified
- [ ] Audit logging operational
- [ ] Error messages sanitized
- [ ] SSRF protection validated

### Post-deployment

- [ ] Monitor error rates
- [ ] Check security alerts
- [ ] Verify audit logs
- [ ] Test payment flow
- [ ] Validate rate limiting
- [ ] Review security metrics

## Maintenance

### Weekly Tasks
- Review security alerts
- Check failed authentication attempts
- Monitor payment fraud scores
- Update rate limit thresholds

### Monthly Tasks
- Rotate JWT signing keys
- Review and update allowlists
- Audit user permissions
- Security dependency updates

### Quarterly Tasks
- Penetration testing
- Security training
- Incident response drill
- Compliance audit

## Conclusion

This implementation guide provides a structured approach to securing the C2M API V2. Following these phases ensures critical vulnerabilities are addressed first while building towards a comprehensive security posture. Regular testing and monitoring are essential for maintaining security over time.