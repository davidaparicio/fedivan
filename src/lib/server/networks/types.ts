import type { Failure, Network, Page } from '../../timeline/types.ts';

// The contract is specs/001-merged-timeline/contracts/network-module.md.

export interface StartInput {
  /** Bluesky handle, or Mastodon server. */
  identifier: string;
  /** Callback address. */
  returnTo: string;
  /** True only after the reader agreed. */
  acceptBroadAccess: boolean;
}

export type StartResult =
  | { result: 'redirect'; url: string }
  | { result: 'broad_access_needed' }
  | { result: 'invalid'; reason: 'not_found' | 'not_supported' };

export type FinishResult = { result: 'connected' } | { result: 'refused' } | { result: 'expired' };

export interface NetworkModule {
  readonly network: Network;
  /** Starts a sign-in. Never receives a password. */
  startConnection(input: StartInput): Promise<StartResult>;
  /** Ends a sign-in, from the network's return address. */
  finishConnection(params: URLSearchParams): Promise<FinishResult>;
  /** One page of the home timeline, newest first. Without a cursor, the newest page. */
  fetchPage(cursor: string | undefined, signal: AbortSignal): Promise<Page>;
  /** Erases the local access, then tells the network. Throws if the network could not be told. */
  disconnect(): Promise<void>;
}

/** The network is the cause. Carries nothing received from it. */
export class NetworkError extends Error {
  override name = 'NetworkError';
  readonly failure: Failure;
  constructor(failure: Failure) {
    super(failure.kind);
    this.failure = failure;
  }
}

export class NotConnectedError extends Error {
  override name = 'NotConnectedError';
}
