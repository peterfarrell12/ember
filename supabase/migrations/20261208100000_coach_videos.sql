-- A coach's own demonstration videos.
--
-- The coach-files bucket takes short videos as well as PDFs and pictures, so a coach can upload a demonstration
-- of one of their own exercises instead of linking to one kept elsewhere. A video is filed like any other
-- upload: a library item names it, and only the coach and the clients that item goes to can make a link to it
-- (coach_file_ok). The bucket's limit rises to 50 MB for a video; the app holds documents and pictures to 25 MB.
update storage.buckets
   set file_size_limit = 52428800,
       allowed_mime_types = array[
         'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
         'video/mp4', 'video/quicktime', 'video/webm'
       ]
 where id = 'coach-files';
