import 'expo-router/entry';
import './src/features/analysis/background';
import { keepDatabasesOutOfBackup } from './src/features/storage/backup';

keepDatabasesOutOfBackup();
