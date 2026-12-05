-- חמש שורות דוגמה, שייכות למשתמש של דובב
insert into public.library_items (user_id, kind, url, title, summary, tags, topic, ai_state, status)
select u.id, v.kind, v.url, v.title, v.summary, v.tags::jsonb, v.topic, 'done', v.status
from auth.users u
cross join (values
  ('link', 'https://example.com/intro-automation', 'מבוא לאוטומציה', 'סקירה בסיסית של אוטומציה: מושגים מרכזיים, דוגמאות לשימושים נפוצים, והיתרונות שלה בעבודה יומיומית.', '["אוטומציה","תהליכים","כלים"]', 'אוטומציה', 'to_read'),
  ('link', 'https://example.com/ai-tools-daily', 'כלים של AI לעבודה יומיומית', 'היכרות עם כלי AI מובילים וכיצד לשלב אותם בעבודה ובלמידה.', '["AI","כלים","פרודוקטיביות"]', 'בינה מלאכותית', 'important'),
  ('youtube', 'https://www.youtube.com/watch?v=example001', 'איך לבנות תהליך אוטומטי', 'צעדים מעשיים לבניית תהליך אוטומטי, מהתכנון ועד ליישום.', '["אוטומציה","n8n","תהליכים"]', 'אוטומציה', 'read'),
  ('link', 'https://example.com/what-is-api', 'מה זה API ואיך מחברים מערכות', 'הסבר פשוט על ממשקי API, בקשות ותשובות, ואיך מערכות מדברות זו עם זו.', '["API","חיבור מערכות"]', 'חיבור מערכות', null),
  ('link', 'https://example.com/prompt-basics', 'יסודות כתיבת פרומפטים', 'עקרונות לכתיבת פרומפט טוב: תפקיד, הקשר, משימה, פורמט ומגבלות.', '["פרומפטים","AI"]', 'פרומפטים', 'to_read')
) as v(kind, url, title, summary, tags, topic, status)
where u.email = 'dvoice.info@gmail.com'
on conflict (user_id, url) do nothing;
