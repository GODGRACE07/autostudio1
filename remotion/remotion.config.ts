import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg'); // faster than png; fine for flat 2D art
Config.setOverwriteOutput(true);
Config.setPixelFormat('yuv420p');
Config.setCodec('h264');
