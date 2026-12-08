import test from 'node:test';
import assert from 'node:assert/strict';
import {createLoginRequest,parseCallback,summarizeHistory} from '../tools/nintendo-play-activity-probe.mjs';

test('login request uses PKCE and the expected Nintendo redirect',()=>{
  const login=createLoginRequest();
  const url=new URL(login.url);
  assert.equal(url.origin,'https://accounts.nintendo.com');
  assert.equal(url.pathname,'/connect/1.0.0/authorize');
  assert.equal(url.searchParams.get('client_id'),'5c38e31cd085304b');
  assert.equal(url.searchParams.get('redirect_uri'),'npf5c38e31cd085304b://auth');
  assert.equal(url.searchParams.get('response_type'),'session_token_code');
  assert.equal(url.searchParams.get('session_token_code_challenge_method'),'S256');
  assert.ok(login.verifier.length>30);
  assert.ok(url.searchParams.get('session_token_code_challenge'));
});

test('callback parser accepts the matching callback and rejects a mismatched state',()=>{
  const login=createLoginRequest();
  const callback=`npf5c38e31cd085304b://auth#session_token_code=one-time-code&state=${login.state}`;
  assert.deepEqual(parseCallback(callback,login.state),{code:'one-time-code',stateReturned:true});
  assert.throws(()=>parseCallback('https://example.com/#session_token_code=x',login.state),/不是本次 Nintendo 登录/);
  assert.throws(()=>parseCallback('npf5c38e31cd085304b://auth#session_token_code=x&state=wrong',login.state),/state 不匹配/);
});

test('summary counts games, platforms, minutes and recent daily coverage',()=>{
  const report=summarizeHistory({
    lastUpdatedAt:'2026-12-07T00:00:00Z',
    playHistories:[
      {titleId:'a',titleName:'Game A',platform:'Nintendo Switch',totalPlayedMinutes:120,firstPlayedAt:'2020-01-01T00:00:00Z',lastPlayedAt:'2026-12-06T00:00:00Z',imageUrl:'https://example.com/a.png'},
      {titleId:'b',titleName:'Game B',platform:'Nintendo Switch 2',totalPlayedMinutes:60,firstPlayedAt:'2026-01-01T00:00:00Z',lastPlayedAt:'2026-12-07T00:00:00Z'}
    ],
    recentPlayHistories:[
      {playedDate:'2026-12-06',dailyPlayHistories:[{titleId:'a',totalPlayedMinutes:20}]},
      {playedDate:'2026-12-07',dailyPlayHistories:[{titleId:'b',totalPlayedMinutes:30}]}
    ]
  });
  assert.equal(report.titleEntries,2);
  assert.equal(report.uniqueTitleIds,2);
  assert.deepEqual(report.platforms,{'Nintendo Switch':1,'Nintendo Switch 2':1});
  assert.equal(report.totalPlayedMinutes,180);
  assert.equal(report.totalPlayedHours,3);
  assert.equal(report.recentDaily.dayCount,2);
  assert.equal(report.recentDaily.titleDayEntries,2);
  assert.equal(report.missingFields.imageUrl,1);
});
