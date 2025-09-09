import {
  CognitoIdentityProviderClient,
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  AdminUpdateUserAttributesCommand,
  AdminGetUserCommand,
  AdminDeleteUserCommand,
  AdminInitiateAuthCommand,
  GetUserCommand,
  AuthFlowType,
  MessageActionType,
} from '@aws-sdk/client-cognito-identity-provider';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';

export class CognitoClient {
  private client: CognitoIdentityProviderClient;
  private userPoolId: string;
  private clientId: string;

  constructor(region: string, userPoolId: string, clientId: string) {
    this.client = new CognitoIdentityProviderClient({ region });
    this.userPoolId = userPoolId;
    this.clientId = clientId;
  }

  /**
   * Create a service user for long-term token
   */
  async createServiceUser(
    clientId: string,
    maxTokenTtl: number
  ): Promise<{ username: string; password: string }> {
    const username = `svc_${clientId}_${uuidv4()}`;
    const password = this.generateSecurePassword();

    try {
      // Create user
      await this.client.send(
        new AdminCreateUserCommand({
          UserPoolId: this.userPoolId,
          Username: username,
          UserAttributes: [
            { Name: 'custom:clientId', Value: clientId },
            { Name: 'custom:tokenType', Value: 'LONG' },
            { Name: 'custom:maxTokenTtl', Value: String(maxTokenTtl) },
          ],
          MessageAction: MessageActionType.SUPPRESS, // Don't send welcome email
          TemporaryPassword: password,
        })
      );

      // Set permanent password
      await this.client.send(
        new AdminSetUserPasswordCommand({
          UserPoolId: this.userPoolId,
          Username: username,
          Password: password,
          Permanent: true,
        })
      );

      return { username, password };
    } catch (error) {
      console.error('Failed to create service user:', error);
      throw new Error('Failed to create service user');
    }
  }

  /**
   * Authenticate user and get tokens
   */
  async authenticateUser(
    username: string,
    password: string
  ): Promise<{
    accessToken: string;
    idToken: string;
    refreshToken: string;
    expiresIn: number;
  }> {
    try {
      const response = await this.client.send(
        new AdminInitiateAuthCommand({
          UserPoolId: this.userPoolId,
          ClientId: this.clientId,
          AuthFlow: AuthFlowType.ADMIN_USER_PASSWORD_AUTH,
          AuthParameters: {
            USERNAME: username,
            PASSWORD: password,
          },
        })
      );

      if (!response.AuthenticationResult) {
        throw new Error('Authentication failed');
      }

      return {
        accessToken: response.AuthenticationResult.AccessToken!,
        idToken: response.AuthenticationResult.IdToken!,
        refreshToken: response.AuthenticationResult.RefreshToken!,
        expiresIn: response.AuthenticationResult.ExpiresIn!,
      };
    } catch (error) {
      console.error('Authentication error:', error);
      throw new Error('Authentication failed');
    }
  }

  /**
   * Update user attributes
   */
  async updateUserAttributes(
    username: string,
    attributes: Record<string, string>
  ): Promise<void> {
    const userAttributes = Object.entries(attributes).map(([name, value]) => ({
      Name: name.startsWith('custom:') ? name : `custom:${name}`,
      Value: value,
    }));

    try {
      await this.client.send(
        new AdminUpdateUserAttributesCommand({
          UserPoolId: this.userPoolId,
          Username: username,
          UserAttributes: userAttributes,
        })
      );
    } catch (error) {
      console.error('Failed to update user attributes:', error);
      throw new Error('Failed to update user attributes');
    }
  }

  /**
   * Get user details
   */
  async getUser(username: string): Promise<Record<string, string>> {
    try {
      const response = await this.client.send(
        new AdminGetUserCommand({
          UserPoolId: this.userPoolId,
          Username: username,
        })
      );

      const attributes: Record<string, string> = {};
      response.UserAttributes?.forEach((attr) => {
        if (attr.Name && attr.Value) {
          attributes[attr.Name] = attr.Value;
        }
      });

      return attributes;
    } catch (error) {
      console.error('Failed to get user:', error);
      throw new Error('User not found');
    }
  }

  /**
   * Get user details using an access token (validates the token)
   */
  async getUserWithToken(accessToken: string): Promise<{ Username?: string; UserAttributes?: Array<{ Name?: string; Value?: string }> }> {
    try {
      const response = await this.client.send(
        new GetUserCommand({
          AccessToken: accessToken,
        })
      );

      return response;
    } catch (error) {
      console.error('Failed to get user with token:', error);
      throw error;
    }
  }

  /**
   * Delete user
   */
  async deleteUser(username: string): Promise<void> {
    try {
      await this.client.send(
        new AdminDeleteUserCommand({
          UserPoolId: this.userPoolId,
          Username: username,
        })
      );
    } catch (error) {
      console.error('Failed to delete user:', error);
      throw new Error('Failed to delete user');
    }
  }

  /**
   * Generate a secure password that meets Cognito requirements
   */
  private generateSecurePassword(): string {
    const length = 32;
    const charset =
      'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+';
    let password = '';

    // Ensure password meets all requirements
    password += 'A'; // Uppercase
    password += 'a'; // Lowercase
    password += '1'; // Digit
    password += '!'; // Symbol

    // Fill the rest randomly
    for (let i = 4; i < length; i++) {
      const randomIndex = crypto.randomInt(0, charset.length);
      password += charset[randomIndex];
    }

    // Shuffle the password
    return password
      .split('')
      .sort(() => 0.5 - Math.random())
      .join('');
  }

  /**
   * Verify if a username exists
   */
  async userExists(username: string): Promise<boolean> {
    try {
      await this.getUser(username);
      return true;
    } catch {
      return false;
    }
  }
}