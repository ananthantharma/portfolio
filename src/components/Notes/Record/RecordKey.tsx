'use client';
import React from 'react';

import {startSoon, useRecordKey} from './keys';

/** Stands in for the recorder until it is first opened, so that its key works from the start. */
const RecordKey = React.memo(function RecordKey({onPress}: {onPress: () => void}) {
  useRecordKey(() => {
    startSoon();
    onPress();
  });
  return null;
});

export default RecordKey;
