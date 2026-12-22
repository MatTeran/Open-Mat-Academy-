import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  fetchPublishedAnnouncements,
  type LiveAnnouncementRow,
} from '../../services/supabase/liveData';
import { useMembership } from './MembershipProvider';

import {
  ANNOUNCEMENTS,
  OPEN_MATS,
  SEMINARS,
  TEAM_CHAT_MESSAGES,
  BIRTHDAYS,
} from '../mocks/community';
import type {
  Announcement,
  ChatMessage,
  MemberBirthday,
  OpenMatSession,
  Seminar,
} from '../../types/community';

const ANNOUNCEMENT_CACHE_PREFIX = '@my-gi/announcements/';

export type AnnouncementsStatus = 'demo' | 'loading' | 'ready' | 'error';

function mapLiveAnnouncement(row: LiveAnnouncementRow): Announcement {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    authorName: row.author_name,
    createdAt: row.published_at ?? row.created_at,
    pinned: row.category === 'urgent',
    comments: [],
  };
}

interface CommunityContextValue {
  /** True for guests: birthdays, seminars, open mats and chat are samples. */
  isSample: boolean;
  announcements: Announcement[];
  /** 'demo' shows sample posts; otherwise the academy's published announcements. */
  announcementsStatus: AnnouncementsStatus;
  refreshAnnouncements: () => Promise<void>;
  birthdays: MemberBirthday[];
  seminars: Seminar[];
  openMats: OpenMatSession[];
  chatMessages: ChatMessage[];
  getAnnouncement: (id: string) => Announcement | undefined;
  addComment: (announcementId: string, body: string, authorName: string) => void;
  toggleSeminarRegistration: (seminarId: string) => void;
  sendChatMessage: (body: string, authorName: string) => void;
}

const CommunityContext = createContext<CommunityContextValue | null>(null);

export function CommunityProvider({ children }: PropsWithChildren) {
  const { liveAcademyId } = useMembership();
  const [announcements, setAnnouncements] = useState(ANNOUNCEMENTS);
  const [announcementsStatus, setAnnouncementsStatus] = useState<AnnouncementsStatus>('demo');

  const refreshAnnouncements = useCallback(async () => {
    if (!liveAcademyId) {
      return;
    }
    const cacheKey = `${ANNOUNCEMENT_CACHE_PREFIX}${liveAcademyId}`;
    try {
      const rows = await fetchPublishedAnnouncements(liveAcademyId);
      const mapped = rows.map(mapLiveAnnouncement);
      // Keep comments typed on this phone during the session.
      setAnnouncements((current) =>
        mapped.map((item) => ({
          ...item,
          comments: current.find((existing) => existing.id === item.id)?.comments ?? [],
        })),
      );
      setAnnouncementsStatus('ready');
      AsyncStorage.setItem(cacheKey, JSON.stringify(mapped)).catch(() => undefined);
    } catch {
      try {
        const raw = await AsyncStorage.getItem(cacheKey);
        if (raw) {
          setAnnouncements(JSON.parse(raw) as Announcement[]);
          setAnnouncementsStatus('ready');
          return;
        }
      } catch {
        // ignore
      }
      setAnnouncementsStatus('error');
    }
  }, [liveAcademyId]);

  useEffect(() => {
    if (!liveAcademyId) {
      setAnnouncements(ANNOUNCEMENTS);
      setAnnouncementsStatus('demo');
      return;
    }
    setAnnouncements([]);
    setAnnouncementsStatus('loading');
    void refreshAnnouncements();
  }, [liveAcademyId, refreshAnnouncements]);
  const [seminars, setSeminars] = useState(SEMINARS);
  const [chatMessages, setChatMessages] = useState(TEAM_CHAT_MESSAGES);

  const getAnnouncement = useCallback(
    (id: string) => announcements.find((item) => item.id === id),
    [announcements],
  );

  const addComment = useCallback(
    (announcementId: string, body: string, authorName: string) => {
      const trimmed = body.trim();
      if (!trimmed) {
        return;
      }

      setAnnouncements((current) =>
        current.map((item) => {
          if (item.id !== announcementId) {
            return item;
          }
          return {
            ...item,
            comments: [
              ...item.comments,
              {
                id: `c-${Date.now()}`,
                authorName,
                body: trimmed,
                createdAt: new Date().toISOString(),
              },
            ],
          };
        }),
      );
    },
    [],
  );

  const toggleSeminarRegistration = useCallback((seminarId: string) => {
    setSeminars((current) =>
      current.map((item) => {
        if (item.id !== seminarId) {
          return item;
        }
        const registered = !item.registered;
        return {
          ...item,
          registered,
          spotsLeft: registered
            ? Math.max(item.spotsLeft - 1, 0)
            : item.spotsLeft + 1,
        };
      }),
    );
  }, []);

  const sendChatMessage = useCallback((body: string, authorName: string) => {
    const trimmed = body.trim();
    if (!trimmed) {
      return;
    }
    setChatMessages((current) => [
      ...current,
      {
        id: `m-${Date.now()}`,
        authorName,
        body: trimmed,
        createdAt: new Date().toISOString(),
        mine: true,
      },
    ]);
  }, []);

  const value = useMemo(
    () => ({
      announcements,
      announcementsStatus,
      refreshAnnouncements,
      // Sample birthdays, seminars and chat are for guests only.
      isSample: !liveAcademyId,
      birthdays: liveAcademyId ? [] : BIRTHDAYS,
      seminars: liveAcademyId ? [] : seminars,
      openMats: liveAcademyId ? [] : OPEN_MATS,
      chatMessages: liveAcademyId ? [] : chatMessages,
      getAnnouncement,
      addComment,
      toggleSeminarRegistration,
      sendChatMessage,
    }),
    [
      liveAcademyId,
      addComment,
      announcements,
      announcementsStatus,
      refreshAnnouncements,
      chatMessages,
      getAnnouncement,
      seminars,
      sendChatMessage,
      toggleSeminarRegistration,
    ],
  );

  return (
    <CommunityContext.Provider value={value}>
      {children}
    </CommunityContext.Provider>
  );
}

export function useCommunity(): CommunityContextValue {
  const context = useContext(CommunityContext);
  if (!context) {
    throw new Error('useCommunity must be used within CommunityProvider.');
  }
  return context;
}
