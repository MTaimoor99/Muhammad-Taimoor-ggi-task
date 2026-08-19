import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '../../users/domain/user.entity';
import { UsersRepository } from '../../users/repositories/users.repository';
import { JwtAuthGuard } from './jwt-auth.guard';

function makeContext(authorization?: string): {
  context: ExecutionContext;
  request: { headers: Record<string, string | undefined>; user?: unknown };
} {
  const request: {
    headers: Record<string, string | undefined>;
    user?: unknown;
  } = { headers: { authorization } };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('JwtAuthGuard', () => {
  function setup() {
    const verifyAsync = jest.fn();
    const findById = jest.fn();
    const guard = new JwtAuthGuard(
      { verifyAsync } as unknown as JwtService,
      { findById } as unknown as UsersRepository,
    );
    return { guard, verifyAsync, findById };
  }

  it('rejects a request with no bearer token', async () => {
    const { guard } = setup();
    const { context } = makeContext(undefined);

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects a token that fails signature/expiry verification', async () => {
    const { guard, verifyAsync } = setup();
    verifyAsync.mockRejectedValue(new Error('bad signature'));
    const { context } = makeContext('Bearer bad-token');

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects a validly-signed token whose user no longer exists', async () => {
    const { guard, verifyAsync, findById } = setup();
    verifyAsync.mockResolvedValue({ sub: 'deleted-user', email: 'x@y.com' });
    findById.mockResolvedValue(null);
    const { context } = makeContext('Bearer stale-token');

    await expect(guard.canActivate(context)).rejects.toThrow(
      new UnauthorizedException('User no longer exists'),
    );
  });

  it('allows a validly-signed token for a user that still exists', async () => {
    const { guard, verifyAsync, findById } = setup();
    verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'demo@ggi-task.dev',
    });
    findById.mockResolvedValue(
      new User('user-1', 'demo@ggi-task.dev', 'hash', 3, 'Free'),
    );
    const { context, request } = makeContext('Bearer good-token');

    const allowed = await guard.canActivate(context);

    expect(allowed).toBe(true);
    expect(request.user).toEqual({ id: 'user-1', email: 'demo@ggi-task.dev' });
  });
});
