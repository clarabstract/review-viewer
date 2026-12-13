// What a live page knows of its server, for every part drawn under its
// LiveRoot (src/ui/LiveRoot.jsx): the connection (connection.mjs's state),
// the out-of-date notice, and how to dismiss it or reload. Outside a LiveRoot
// (a static copy, a test drawing one part) it is connected, with no notice.
import { createContext, useContext } from 'react';
import { initial, noticeInitial } from './connection.mjs';

export const LiveContext = createContext({
  connection: initial,
  notice: noticeInitial,
  unreadable: false,
  pageVersion: null,
  dismiss() {},
  reload() {},
});

export const useLive = () => useContext(LiveContext);
