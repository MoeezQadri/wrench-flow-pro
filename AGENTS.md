
- Load whole org lists with `fetchAllRows` (src/utils/fetch-all-rows.ts), never a bare select: the API caps one request at 1000 rows and silently drops the rest.
