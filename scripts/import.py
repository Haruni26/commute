"""Convert Halifax's GTFS zip into a compact, server-only schedule."""
import csv
import datetime as dt
import gzip
import io
import json
import re
import sys
import zipfile
from collections import defaultdict
from urllib.request import urlopen

url = 'https://gtfs.halifax.ca/static/google_transit.zip'
feed = zipfile.ZipFile(sys.argv[1] if len(sys.argv)>1 else io.BytesIO(urlopen(url, timeout=40).read()))


def rows(name):
    with feed.open(name + '.txt') as file:
        yield from csv.DictReader(io.TextIOWrapper(file, encoding='utf-8-sig'))


days = defaultdict(set)
for row in rows('calendar'):
    date = dt.datetime.strptime(row['start_date'], '%Y%m%d')
    while date.strftime('%Y%m%d') <= row['end_date']:
        if row[date.strftime('%A').lower()] == '1':
            days[date.strftime('%Y%m%d')].add(row['service_id'])
        date += dt.timedelta(days=1)
for row in rows('calendar_dates'):
    services = days[row['date']]
    (services.add if row['exception_type']=='1' else services.discard)(row['service_id'])

stops = {s['stop_id']: dict(id=s['stop_id'], name=re.sub(r' \(\d+\)$','',s['stop_name']),
         point=[float(s['stop_lat']),float(s['stop_lon'])]) for s in rows('stops')}
shapes = defaultdict(list)
for s in rows('shapes'):
    shapes[s['shape_id']].append((int(s['shape_pt_sequence']),float(s['shape_pt_lat']),float(s['shape_pt_lon'])))

routes = {r['route_id']: dict(id=r['route_id'], name=r['route_long_name'],
          ferry=r['route_type']=='4', trips=[]) for r in rows('routes')}
trips = {}
for t in rows('trips'):
    trip = dict(id=t['trip_id'], service=t['service_id'], direction=int(t['direction_id']),
                shape=t['shape_id'], calls=[])
    trips[t['trip_id']] = trip
    routes[t['route_id']]['trips'].append(trip)
for s in rows('stop_times'):
    h,m,sec = map(int,s['departure_time'].split(':'))
    trips[s['trip_id']]['calls'].append([int(s['stop_sequence']),s['stop_id'],3600*h+60*m+sec,s['pickup_type']=='1'])
for trip in trips.values():
    trip['calls'].sort()

schedule = dict(days={k:sorted(v) for k,v in days.items()}, routes=list(routes.values()), stops=stops,
                shapes={k:[p[1:] for p in sorted(v)] for k,v in shapes.items()})
with gzip.open('data/halifax.json.gz','wt') as output:
    json.dump(schedule,output,separators=(',',':'))
print(len(routes),'routes,',len(trips),'trips,',min(days),'to',max(days))
