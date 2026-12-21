import { Injectable } from '@nestjs/common';

@Injectable()
export class StudioWrites {
  private pending: Promise<unknown> = Promise.resolve();

  run<T>(write: () => Promise<T>): Promise<T> {
    const result = this.pending.then(write);
    this.pending = result.catch(() => undefined);
    return result;
  }
}
