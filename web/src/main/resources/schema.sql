-- A game is one JSON document: its players (as hashes), its names and its turns. The server plays the turns again to load it
create table if not exists game (
    id       varchar(10) primary key,
    content  character large object not null,
    last_use timestamp with time zone not null
);
create index if not exists game_last_use on game (last_use);
