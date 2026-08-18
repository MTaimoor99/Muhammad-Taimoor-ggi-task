export type SubscriptionType = 'Free' | 'Basic' | 'Pro' | 'Enterprise';

export class User {
  constructor(
    public readonly id: string,
    public readonly email: string,
    public readonly passwordHash: string,
    public readonly messages: number,
    public readonly subscriptionType: SubscriptionType,
  ) {}

  toPublic() {
    return {
      id: this.id,
      email: this.email,
      messages: this.messages,
      subscriptionType: this.subscriptionType,
    };
  }
}
