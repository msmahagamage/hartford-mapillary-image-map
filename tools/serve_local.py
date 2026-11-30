"""Serve the static map locally, including PMTiles HTTP byte-range requests."""
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from pathlib import Path
import argparse,re,shutil,os

class RangeHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        self.byte_range=None
        path=Path(self.translate_path(self.path))
        if not path.is_file() or not self.headers.get('Range'):
            return super().send_head()
        match=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers['Range'])
        if not match:
            self.send_error(416);return None
        size=path.stat().st_size;start=int(match[1]);end=min(int(match[2]) if match[2] else size-1,size-1)
        if start>=size or end<start:
            self.send_response(416);self.send_header('Content-Range',f'bytes */{size}');self.end_headers();return None
        stream=path.open('rb');stream.seek(start);self.byte_range=(start,end)
        self.send_response(206);self.send_header('Content-Type',self.guess_type(str(path)))
        self.send_header('Content-Length',str(end-start+1));self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
        self.send_header('Accept-Ranges','bytes');self.send_header('ETag',f'"{path.stat().st_mtime_ns}-{size}"');self.end_headers()
        return stream
    def copyfile(self,source,outputfile):
        if self.byte_range:
            remaining=self.byte_range[1]-self.byte_range[0]+1
            while remaining:
                data=source.read(min(1024*1024,remaining))
                if not data:break
                outputfile.write(data);remaining-=len(data)
        else:super().copyfile(source,outputfile)
    def log_message(self,*args):pass

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('directory');parser.add_argument('--port',type=int,default=8898);args=parser.parse_args()
    print(f'Serving map at http://127.0.0.1:{args.port}/',flush=True)
    ThreadingHTTPServer(('127.0.0.1',args.port),partial(RangeHandler,directory=str(Path(args.directory).resolve()))).serve_forever()
