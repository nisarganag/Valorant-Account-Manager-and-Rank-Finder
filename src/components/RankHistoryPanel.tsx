import React, { useMemo } from 'react';
import styled, { keyframes } from 'styled-components';
import type { RankHistoryEntry, RankInfo } from '../types';

const rankOrder = ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Ascendant', 'Immortal', 'Radiant'];

function rankScore(rank: string, rr = 0): number {
  const [name, division] = rank.split(' ');
  const tierIndex = rankOrder.indexOf(name);
  if (tierIndex < 0) return 0;
  const tier = Number.parseInt(division || '3', 10);
  return tierIndex * 3 + (Number.isNaN(tier) ? 3 : tier) + Math.max(0, rr) / 100;
}

function formatDate(value: string, includeTime = false): string {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, includeTime
    ? { dateStyle: 'medium', timeStyle: 'short' }
    : { dateStyle: 'medium' }
  ).format(timestamp);
}

interface Props {
  accountId: string;
  accountName: string;
  region: string;
  currentRank?: RankInfo;
  history: RankHistoryEntry[];
  peakRank: string;
  peakRR: number;
  peakIcon: string;
  apiHistory: RankHistoryEntry[];
  isApiLoading: boolean;
  apiError?: string;
  hasApiKey: boolean;
  onRefresh: () => void;
  onClose: () => void;
}

export const RankHistoryPanel: React.FC<Props> = ({
  accountId,
  accountName,
  region,
  currentRank,
  history,
  peakRank,
  peakRR,
  peakIcon,
  apiHistory,
  isApiLoading,
  apiError,
  hasApiKey,
  onRefresh,
  onClose,
}) => {
  const orderedApiHistory = useMemo(
    () => [...apiHistory].sort((a, b) => Date.parse(a.date) - Date.parse(b.date)),
    [apiHistory]
  );
  const orderedSnapshots = useMemo(
    () => [...history].sort((a, b) => Date.parse(a.date) - Date.parse(b.date)),
    [history]
  );
  const latestSnapshot = orderedSnapshots[orderedSnapshots.length - 1];
  const latestMatch = orderedApiHistory[orderedApiHistory.length - 1];
  const liveRank = currentRank?.rank && currentRank.rank !== 'Unranked'
    ? currentRank
    : latestSnapshot || latestMatch;
  const rankEntries = [...orderedSnapshots, ...orderedApiHistory];
  const bestEntry = rankEntries.reduce<RankHistoryEntry | undefined>((best, entry) => {
    if (!best || rankScore(entry.rank, entry.rr) > rankScore(best.rank, best.rr)) return entry;
    return best;
  }, undefined);
  const bestRank = bestEntry?.rank || peakRank || '—';
  const bestRR = bestEntry?.rr ?? peakRR;
  const bestIcon = bestEntry?.icon || peakIcon;
  const recentMatches = [...orderedApiHistory].reverse();
  const recentFiveChange = recentMatches
    .slice(0, 5)
    .reduce((total, entry) => total + (entry.rrChange || 0), 0);
  const chartEntries = apiHistory.length
    ? orderedApiHistory.slice(-20)
    : orderedSnapshots.slice(-20);
  const chartMax = Math.max(
    1,
    ...chartEntries.map((entry) => apiHistory.length ? Math.abs(entry.rrChange || 0) : rankScore(entry.rank))
  );

  return (
    <Overlay onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <Panel role="dialog" aria-modal="true" aria-labelledby="rank-history-title" aria-describedby={accountId}>
        <PanelHeader>
          <div>
            <Eyebrow>COMPETITIVE OVERVIEW · {region.toUpperCase()}</Eyebrow>
            <Heading id="rank-history-title">Rank history</Heading>
            <AccountName id={accountId}>{accountName}</AccountName>
          </div>
          <HeaderActions>
            <RefreshButton type="button" onClick={onRefresh} disabled={!hasApiKey || isApiLoading}>
              {isApiLoading ? <Spinner aria-hidden="true" /> : <span aria-hidden="true">↻</span>}
              {isApiLoading ? 'Loading' : 'Refresh matches'}
            </RefreshButton>
            <CloseButton type="button" onClick={onClose} aria-label="Close rank history">×</CloseButton>
          </HeaderActions>
        </PanelHeader>

        <StatsGrid>
          <StatCard $accent={liveRank?.color}>
            <StatLabel>Current rank</StatLabel>
            <StatMain>
              {liveRank?.icon && <RankIcon src={liveRank.icon} alt="" />}
              <StatValue>{liveRank?.rank || 'Not tracked'}</StatValue>
            </StatMain>
            <StatFoot>{liveRank ? `${liveRank.rr} RR` : 'Refresh this account to track rank'}</StatFoot>
          </StatCard>
          <StatCard $accent={bestEntry?.color}>
            <StatLabel>Peak in history</StatLabel>
            <StatMain>
              {bestIcon && <RankIcon src={bestIcon} alt="" />}
              <StatValue>{bestRank}</StatValue>
            </StatMain>
            <StatFoot>{bestEntry ? `${bestRR} RR recorded` : 'No peak rank recorded yet'}</StatFoot>
          </StatCard>
          <StatCard $positive={recentFiveChange >= 0}>
            <StatLabel>Last 5 match change</StatLabel>
            <StatMain>
              <StatValue>{apiHistory.length ? `${recentFiveChange > 0 ? '+' : ''}${recentFiveChange} RR` : '—'}</StatValue>
            </StatMain>
            <StatFoot>{apiHistory.length ? `${Math.min(5, apiHistory.length)} recent matches` : 'HenrikDev match history'}</StatFoot>
          </StatCard>
          <StatCard>
            <StatLabel>History tracked</StatLabel>
            <StatMain><StatValue>{apiHistory.length || history.length}</StatValue></StatMain>
            <StatFoot>{apiHistory.length ? 'competitive matches' : 'saved rank checks'}</StatFoot>
          </StatCard>
        </StatsGrid>

        <Section>
          <SectionHeader>
            <div>
              <SectionTitle>{apiHistory.length ? 'Recent RR movement' : 'Rank progression'}</SectionTitle>
              <SectionDescription>
                {apiHistory.length
                  ? 'RR gained or lost in each recent competitive match.'
                  : 'Rank snapshots saved whenever this account rank was refreshed.'}
              </SectionDescription>
            </div>
            <ChartLegend>
              <LegendDot $color={apiHistory.length ? '#36c98f' : 'currentColor'} />
              {apiHistory.length ? 'RR gained / lost' : 'Rank tier'}
            </ChartLegend>
          </SectionHeader>

          {chartEntries.length > 0 ? (
            <Chart aria-label={apiHistory.length ? 'Recent RR movement chart' : 'Saved rank progression chart'}>
              <ChartBars>
                {chartEntries.map((entry, index) => {
                  const delta = entry.rrChange || 0;
                  const value = apiHistory.length ? Math.abs(delta) : rankScore(entry.rank);
                  const height = Math.max(8, (value / chartMax) * 100);
                  const tooltip = apiHistory.length
                    ? `${entry.rank} · ${delta > 0 ? '+' : ''}${delta} RR · ${entry.map || 'Map unavailable'} · ${formatDate(entry.date, true)}`
                    : `${entry.rank} · ${entry.rr} RR · ${formatDate(entry.date, true)}`;
                  return (
                    <ChartBar
                      key={`${entry.matchId || entry.date}-${index}`}
                      $height={height}
                      $color={apiHistory.length ? (delta >= 0 ? '#36c98f' : '#ff6473') : entry.color}
                      title={tooltip}
                      aria-label={tooltip}
                    />
                  );
                })}
              </ChartBars>
              <ChartScale>
                <span>{formatDate(chartEntries[0].date)}</span>
                <span>{formatDate(chartEntries[chartEntries.length - 1].date)}</span>
              </ChartScale>
            </Chart>
          ) : (
            <EmptyChart>
              <EmptyIcon aria-hidden="true">⌁</EmptyIcon>
              <strong>No rank history yet</strong>
              <span>Refresh this account to save rank snapshots.</span>
            </EmptyChart>
          )}
        </Section>

        <Section>
          <SectionHeader>
            <div>
              <SectionTitle>Match details</SectionTitle>
              <SectionDescription>Map, act, rank, RR movement, and rating from the match-history response.</SectionDescription>
            </div>
            <MatchCount>{apiHistory.length} matches</MatchCount>
          </SectionHeader>

          {apiError && (
            <ErrorNotice role="alert">
              <span>{apiError}</span>
              <InlineButton type="button" onClick={onRefresh} disabled={!hasApiKey || isApiLoading}>Try again</InlineButton>
            </ErrorNotice>
          )}
          {isApiLoading && <LoadingNotice><Spinner aria-hidden="true" /> Fetching recent matches…</LoadingNotice>}
          {hasApiKey && !isApiLoading && !apiError && apiHistory.length === 0 && (
            <Notice>No competitive match history was returned for this account.</Notice>
          )}

          {recentMatches.length > 0 ? (
            <MatchList>
              {recentMatches.map((entry, index) => (
                <MatchRow key={`${entry.matchId || entry.date}-${index}`}>
                  <MatchRankIcon $color={entry.color}>
                    {entry.icon ? <img src={entry.icon} alt="" /> : <span>{entry.rank.slice(0, 1)}</span>}
                  </MatchRankIcon>
                  <MatchInfo>
                    <MatchTopLine>
                      <MatchRank>{entry.rank}</MatchRank>
                      {entry.season && <SeasonBadge>{entry.season}</SeasonBadge>}
                    </MatchTopLine>
                    <MatchMeta>
                      <span>{entry.map || 'Map unavailable'}</span>
                      <span>{formatDate(entry.date, true)}</span>
                    </MatchMeta>
                  </MatchInfo>
                  <MatchRating>
                    {typeof entry.rrChange === 'number' && (
                      <RRChange $positive={entry.rrChange >= 0}>
                        {entry.rrChange > 0 ? '+' : ''}{entry.rrChange} RR
                      </RRChange>
                    )}
                    <RatingDetail>{entry.rr} RR</RatingDetail>
                    {typeof entry.elo === 'number' && <RatingDetail>{entry.elo} ELO</RatingDetail>}
                  </MatchRating>
                </MatchRow>
              ))}
            </MatchList>
          ) : history.length > 0 ? (
            <MatchList>
              {[...orderedSnapshots].reverse().map((entry, index) => (
                <MatchRow key={`${entry.date}-${index}`}>
                  <MatchRankIcon $color={entry.color}>
                    {entry.icon ? <img src={entry.icon} alt="" /> : <span>{entry.rank.slice(0, 1)}</span>}
                  </MatchRankIcon>
                  <MatchInfo>
                    <MatchTopLine><MatchRank>{entry.rank}</MatchRank><SnapshotBadge>Saved check</SnapshotBadge></MatchTopLine>
                    <MatchMeta><span>Rank snapshot</span><span>{formatDate(entry.date, true)}</span></MatchMeta>
                  </MatchInfo>
                  <MatchRating><RatingDetail>{entry.rr} RR</RatingDetail></MatchRating>
                </MatchRow>
              ))}
            </MatchList>
          ) : (
            <EmptyList>No match details or saved snapshots to show yet.</EmptyList>
          )}
        </Section>
      </Panel>
    </Overlay>
  );
};

const fadeIn = keyframes`
  from { opacity: 0; transform: translateY(10px) scale(0.99); }
  to { opacity: 1; transform: translateY(0) scale(1); }
`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  overflow-y: auto;
  background: rgba(5, 8, 12, 0.78);
  backdrop-filter: blur(9px);
`;

const Panel = styled.div`
  width: min(100%, 980px);
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  padding: 24px;
  border: 1px solid ${p => p.theme.colors.border};
  border-radius: 18px;
  background: linear-gradient(160deg, ${p => p.theme.colors.surface}, ${p => p.theme.colors.background} 72%);
  box-shadow: 0 28px 80px rgba(0, 0, 0, 0.55);
  animation: ${fadeIn} 220ms ease-out;

  @media (max-width: 640px) {
    padding: 18px 14px;
  }
`;

const PanelHeader = styled.header`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 20px;
`;

const Eyebrow = styled.div`
  color: ${p => p.theme.colors.primary};
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 1.5px;
`;

const Heading = styled.h2`
  margin: 5px 0 3px;
  color: ${p => p.theme.colors.text.primary};
  font-size: 24px;
  letter-spacing: -0.5px;
`;

const AccountName = styled.div`
  color: ${p => p.theme.colors.text.secondary};
  font-size: 12px;
`;

const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

const RefreshButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 12px;
  border: 1px solid ${p => p.theme.colors.border};
  border-radius: 9px;
  background: ${p => p.theme.colors.background};
  color: ${p => p.theme.colors.text.primary};
  font: inherit;
  font-size: 11px;
  font-weight: 650;
  cursor: pointer;
  &:hover:not(:disabled) { border-color: ${p => p.theme.colors.primary}; color: ${p => p.theme.colors.primary}; }
  &:disabled { opacity: 0.55; cursor: not-allowed; }
`;

const CloseButton = styled.button`
  width: 36px;
  height: 36px;
  border: 1px solid ${p => p.theme.colors.border};
  border-radius: 9px;
  background: transparent;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 23px;
  line-height: 1;
  cursor: pointer;
  &:hover { border-color: ${p => p.theme.colors.primary}; color: ${p => p.theme.colors.primary}; }
`;

const StatsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  @media (max-width: 720px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
`;

const StatCard = styled.div<{ $accent?: string; $positive?: boolean }>`
  min-width: 0;
  padding: 14px;
  border: 1px solid ${p => p.theme.colors.border};
  border-top: 2px solid ${p => p.$accent || (p.$positive === undefined ? p.theme.colors.border : p.$positive ? '#36c98f' : '#ff6473')};
  border-radius: 11px;
  background: ${p => p.theme.colors.background}b8;
`;

const StatLabel = styled.div`
  color: ${p => p.theme.colors.text.secondary};
  font-size: 9px;
  font-weight: 750;
  letter-spacing: 0.7px;
  text-transform: uppercase;
`;

const StatMain = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 32px;
  margin-top: 7px;
`;

const StatValue = styled.div`
  overflow: hidden;
  color: ${p => p.theme.colors.text.primary};
  font-size: 16px;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const StatFoot = styled.div`
  margin-top: 5px;
  overflow: hidden;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const RankIcon = styled.img`
  width: 25px;
  height: 25px;
  object-fit: contain;
`;

const Section = styled.section`
  margin-top: 20px;
  padding: 16px;
  border: 1px solid ${p => p.theme.colors.border};
  border-radius: 13px;
  background: ${p => p.theme.colors.background}80;
`;

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 13px;
`;

const SectionTitle = styled.h3`
  margin: 0;
  color: ${p => p.theme.colors.text.primary};
  font-size: 14px;
`;

const SectionDescription = styled.p`
  margin: 4px 0 0;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 10px;
  line-height: 1.4;
`;

const ChartLegend = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 9px;
`;

const LegendDot = styled.span<{ $color: string }>`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${p => p.$color};
`;

const Chart = styled.div`
  padding: 15px 14px 8px;
  border: 1px solid ${p => p.theme.colors.border};
  border-radius: 10px;
  background: ${p => p.theme.colors.surface};
`;

const ChartBars = styled.div`
  display: flex;
  align-items: flex-end;
  gap: 5px;
  height: 112px;
  overflow: hidden;
`;

const ChartBar = styled.div<{ $height: number; $color: string }>`
  flex: 1 1 7px;
  min-width: 4px;
  max-width: 22px;
  height: ${p => p.$height}%;
  border-radius: 4px 4px 1px 1px;
  background: ${p => p.$color};
  opacity: 0.82;
  transition: height 180ms ease, opacity 180ms ease, filter 180ms ease;
  &:hover { opacity: 1; filter: brightness(1.18); }
`;

const ChartScale = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 9px;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 9px;
`;

const EmptyChart = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 150px;
  border: 1px dashed ${p => p.theme.colors.border};
  border-radius: 10px;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 11px;
  strong { margin: 6px 0 3px; color: ${p => p.theme.colors.text.primary}; font-size: 13px; }
`;

const EmptyIcon = styled.span`font-size: 22px; color: ${p => p.theme.colors.primary};`;
const MatchCount = styled.span`color: ${p => p.theme.colors.text.secondary}; font-size: 10px; white-space: nowrap;`;

const Notice = styled.div`
  padding: 11px 12px;
  border: 1px solid ${p => p.theme.colors.primary}35;
  border-radius: 9px;
  background: ${p => p.theme.colors.primary}10;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 11px;
  line-height: 1.45;
`;

const ErrorNotice = styled(Notice)`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  border-color: ${p => p.theme.colors.error}65;
  background: ${p => p.theme.colors.error}10;
`;

const InlineButton = styled.button`
  flex: 0 0 auto;
  border: 0;
  background: transparent;
  color: ${p => p.theme.colors.primary};
  font: inherit;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  &:disabled { opacity: 0.55; cursor: not-allowed; }
`;

const LoadingNotice = styled.div`
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 11px 12px;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 11px;
`;

const MatchList = styled.div`
  display: flex;
  flex-direction: column;
  max-height: 330px;
  overflow-y: auto;
`;

const MatchRow = styled.div`
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 10px 4px;
  border-bottom: 1px solid ${p => p.theme.colors.border}80;
  &:last-child { border-bottom: 0; }
`;

const MatchRankIcon = styled.div<{ $color: string }>`
  width: 35px;
  height: 35px;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  border: 1px solid ${p => p.$color}60;
  border-radius: 9px;
  background: ${p => p.$color}15;
  color: ${p => p.$color};
  font-size: 14px;
  font-weight: 800;
  img { width: 26px; height: 26px; object-fit: contain; }
`;

const MatchInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const MatchTopLine = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
`;

const MatchRank = styled.strong`
  overflow: hidden;
  color: ${p => p.theme.colors.text.primary};
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const SeasonBadge = styled.span`
  padding: 2px 6px;
  border-radius: 5px;
  background: ${p => p.theme.colors.primary}18;
  color: ${p => p.theme.colors.primary};
  font-size: 8px;
  font-weight: 700;
`;

const SnapshotBadge = styled(SeasonBadge)`
  background: ${p => p.theme.colors.border}60;
  color: ${p => p.theme.colors.text.secondary};
`;

const MatchMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-top: 4px;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 9px;
`;

const MatchRating = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  flex: 0 0 auto;
`;

const RRChange = styled.strong<{ $positive: boolean }>`
  color: ${p => p.$positive ? '#36c98f' : '#ff6473'};
  font-size: 11px;
`;

const RatingDetail = styled.span`
  color: ${p => p.theme.colors.text.secondary};
  font-size: 9px;
  white-space: nowrap;
`;

const EmptyList = styled.div`
  padding: 28px 12px;
  border: 1px dashed ${p => p.theme.colors.border};
  border-radius: 9px;
  color: ${p => p.theme.colors.text.secondary};
  font-size: 11px;
  text-align: center;
`;

const spin = keyframes`to { transform: rotate(360deg); }`;
const Spinner = styled.span`
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: ${spin} 650ms linear infinite;
`;
